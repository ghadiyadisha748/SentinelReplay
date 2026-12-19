"""FastAPI REST & WebSocket backend for SentinelReplay."""

from __future__ import annotations

import asyncio
import copy
import sys
import threading
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

from fastapi import Body, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, model_validator

# Ensure repository root is importable whether invoked via `uvicorn backend.main:app` or `python backend/main.py`
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.config import Settings, get_settings
from backend.core.agent_runner import AgentRunner, build_default_engine
from backend.core.replay import TimeTravelEngine
from backend.db.snapshot_store import BaseSnapshotStore, StepRecord, utc_now_iso
from backend.demo.scenarios import SCENARIOS, build_scenario_db, get_scenario, list_scenarios
from backend.lambdas.support_tools import get_default_db_state


class StartRunRequest(BaseModel):
    """Request payload for POST /api/runs."""

    scenario: str | None = Field(
        default=None,
        description="Prebuilt scenario ID (prompt_injection, infinite_loop, destructive_delete).",
    )
    scenario_name: str | None = Field(
        default=None,
        description="Optional alias for scenario.",
    )
    mode: Literal["protected", "unprotected"] = "protected"
    user_prompt: str | None = None
    run_id: str | None = None
    background: bool = False

    @model_validator(mode="after")
    def _resolve_scenario(self) -> StartRunRequest:
        chosen = self.scenario or self.scenario_name
        if not chosen or not chosen.strip():
            raise ValueError("Field 'scenario' is required.")
        self.scenario = chosen.strip()
        return self


class ApproveRequest(BaseModel):
    """Request payload for POST /api/runs/{run_id}/approve."""

    step_index: int | None = Field(default=None, ge=1)


class PatchResumeRequest(BaseModel):
    """Request payload for POST /api/runs/{run_id}/patch-resume."""

    target_step: int = Field(..., ge=1)
    patched_output: str


def _make_event_envelope(
    run_id: str,
    event_type: str,
    payload: dict[str, Any],
) -> dict[str, Any]:
    """Build a standardized JSON event message for WebSocket clients."""
    return {
        "event": event_type,
        "event_type": event_type,
        "type": event_type,
        "run_id": run_id,
        "timestamp": utc_now_iso(),
        "data": copy.deepcopy(payload),
    }


def _parse_trip_reason(trip_reason: str | None) -> tuple[str, str]:
    """Extract (rule_code, reason) from a StepRecord.trip_reason string."""
    if not trip_reason:
        return "CIRCUIT_TRIPPED", "Circuit breaker tripped."
    if trip_reason.startswith("[") and "]" in trip_reason:
        end = trip_reason.index("]")
        rule_code = trip_reason[1:end].strip() or "CIRCUIT_TRIPPED"
        reason = trip_reason[end + 1 :].strip() or trip_reason
        return rule_code, reason
    return "CIRCUIT_TRIPPED", trip_reason


class RunEventHub:
    """Thread-safe WebSocket broadcaster and per-run event history buffer."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._history: dict[str, list[dict[str, Any]]] = {}
        self._subscribers: dict[
            str, list[tuple[asyncio.AbstractEventLoop, asyncio.Queue[dict[str, Any]]]]
        ] = {}
        self._active_runs: set[str] = set()

    def mark_active(self, run_id: str) -> None:
        with self._lock:
            self._active_runs.add(run_id)

    def mark_inactive(self, run_id: str) -> None:
        with self._lock:
            self._active_runs.discard(run_id)

    def publish(self, run_id: str, event_type: str, payload: dict[str, Any]) -> dict[str, Any]:
        """Record an event in run history and push it to live WebSocket subscribers."""
        envelope = _make_event_envelope(run_id, event_type, payload)
        with self._lock:
            self._history.setdefault(run_id, []).append(envelope)
            subscribers = list(self._subscribers.get(run_id, []))

        for loop, queue in subscribers:
            if loop.is_closed():
                continue
            try:
                loop.call_soon_threadsafe(queue.put_nowait, envelope)
            except RuntimeError:
                pass
        return envelope

    def subscribe(
        self, run_id: str, loop: asyncio.AbstractEventLoop
    ) -> tuple[list[dict[str, Any]], asyncio.Queue[dict[str, Any]], bool]:
        """Atomically snapshot existing history and register a subscriber queue."""
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
        with self._lock:
            history = list(self._history.get(run_id, []))
            is_active = run_id in self._active_runs
            self._subscribers.setdefault(run_id, []).append((loop, queue))
        return history, queue, is_active

    def unsubscribe(self, run_id: str, queue: asyncio.Queue[dict[str, Any]]) -> None:
        """Remove a closed WebSocket queue from subscribers."""
        with self._lock:
            subs = self._subscribers.get(run_id)
            if not subs:
                return
            remaining = [(lp, q) for lp, q in subs if q is not queue]
            if remaining:
                self._subscribers[run_id] = remaining
            else:
                self._subscribers.pop(run_id, None)

    def synthesize_history_from_store(
        self, store: BaseSnapshotStore, run_id: str
    ) -> list[dict[str, Any]]:
        """Reconstruct WebSocket event stream from persisted snapshots when needed."""
        run = store.get_run(run_id)
        if run is None:
            return []

        steps = store.get_steps(run_id)
        events: list[dict[str, Any]] = [
            _make_event_envelope(run_id, "run_started", run.to_dict())
        ]
        if run.parent_run_id is not None:
            events.append(
                _make_event_envelope(
                    run_id,
                    "run_forked",
                    {
                        "parent_run_id": run.parent_run_id,
                        "new_run_id": run.run_id,
                        "forked_from_step": run.forked_from_step,
                    },
                )
            )

        for step in steps:
            events.append(_make_event_envelope(run_id, "step_added", step.to_dict()))
            if step.status == "tripped":
                rule_code, reason = _parse_trip_reason(step.trip_reason)
                events.append(
                    _make_event_envelope(
                        run_id,
                        "circuit_tripped",
                        {
                            "run_id": run_id,
                            "step_index": step.step_index,
                            "tool_name": step.tool_name,
                            "rule_code": rule_code,
                            "reason": reason,
                        },
                    )
                )
                if step.blame is not None:
                    events.append(
                        _make_event_envelope(run_id, "blame_attributed", step.blame)
                    )

        if run.status == "completed":
            final_reply = ""
            final_db: dict[str, Any] = {}
            if steps:
                if steps[-1].step_type == "llm_thought":
                    final_reply = steps[-1].tool_output_text
                try:
                    final_db = store.get_step_payload(run_id, steps[-1].step_index).get(
                        "db_snapshot", {}
                    )
                except KeyError:
                    final_db = {}
            events.append(
                _make_event_envelope(
                    run_id,
                    "run_completed",
                    {
                        "run_id": run_id,
                        "status": "completed",
                        "final_reply": final_reply,
                        "final_db_state": final_db,
                    },
                )
            )
        elif run.status == "aborted":
            events.append(
                _make_event_envelope(
                    run_id,
                    "run_aborted",
                    {"run_id": run_id, "status": "aborted"},
                )
            )

        return events


class AppRuntime:
    """Holds wired core engine instances, WebSocket hub, and per-run mutation locks."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        store, runner, replay_engine = build_default_engine(self.settings)
        self.store: BaseSnapshotStore = store
        self.runner: AgentRunner = runner
        self.replay_engine: TimeTravelEngine = replay_engine
        self.hub = RunEventHub()
        self._locks_guard = threading.Lock()
        self._run_locks: dict[str, threading.Lock] = {}

    def get_run_lock(self, run_id: str) -> threading.Lock:
        with self._locks_guard:
            lock = self._run_locks.get(run_id)
            if lock is None:
                lock = threading.Lock()
                self._run_locks[run_id] = lock
            return lock


def _get_runtime(app: FastAPI) -> AppRuntime:
    runtime: AppRuntime | None = getattr(app.state, "runtime", None)
    if runtime is None:
        settings: Settings | None = getattr(app.state, "settings_override", None)
        runtime = AppRuntime(settings=settings)
        app.state.runtime = runtime
    return runtime


def _extract_initial_db(scenario_name: str) -> dict[str, Any]:
    if scenario_name in SCENARIOS:
        return build_scenario_db(scenario_name)
    return get_default_db_state()


def _serialize_run_detail(runtime: AppRuntime, run_id: str) -> dict[str, Any]:
    """Assemble full run metadata, steps, forks, blame, and DB snapshots."""
    run = runtime.store.get_run(run_id)
    if run is None:
        raise KeyError(f"Run not found: {run_id}")

    steps: list[StepRecord] = runtime.store.get_steps(run_id)
    forks = runtime.store.list_forks(run_id)
    policy = runtime.store.get_policy("default")

    tripped_record = next((s for s in reversed(steps) if s.status == "tripped"), None)
    tripped_step = tripped_record.to_dict() if tripped_record is not None else None
    blame = tripped_record.blame if tripped_record is not None else None

    final_reply: str | None = None
    if run.status == "completed" and steps and steps[-1].step_type == "llm_thought":
        final_reply = steps[-1].tool_output_text

    initial_db = _extract_initial_db(run.scenario_name)
    current_db = initial_db
    if steps:
        try:
            payload = runtime.store.get_step_payload(run_id, steps[-1].step_index)
            current_db = payload.get("db_snapshot", initial_db)
        except KeyError:
            current_db = initial_db

    return {
        "run_id": run.run_id,
        "scenario_name": run.scenario_name,
        "scenario": run.scenario_name,
        "mode": run.mode,
        "status": run.status,
        "parent_run_id": run.parent_run_id,
        "forked_from_step": run.forked_from_step,
        "created_at": run.created_at,
        "steps": [s.to_dict() for s in steps],
        "forks": [f.to_dict() for f in forks],
        "tripped_step": tripped_step,
        "blame": blame,
        "final_reply": final_reply,
        "initial_db_state": initial_db,
        "db_state": current_db,
        "policy": policy,
    }


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the SentinelReplay FastAPI application."""

    @asynccontextmanager
    async def lifespan(fastapi_app: FastAPI):
        _get_runtime(fastapi_app)
        yield

    fastapi_app = FastAPI(
        title="SentinelReplay API",
        description="Runtime Circuit Breaker, Blame Attribution & Deterministic Time-Travel API",
        version="0.1.0",
        lifespan=lifespan,
    )
    fastapi_app.state.settings_override = settings
    fastapi_app.state.runtime = None

    fastapi_app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @fastapi_app.get("/health")
    async def health_check() -> dict[str, Any]:
        runtime = _get_runtime(fastapi_app)
        return {"status": "ok", "use_aws": runtime.settings.use_aws}

    @fastapi_app.get("/api/scenarios")
    async def api_list_scenarios() -> list[dict[str, Any]]:
        return list_scenarios()

    @fastapi_app.post("/api/runs")
    async def api_start_run(req: StartRunRequest) -> dict[str, Any]:
        runtime = _get_runtime(fastapi_app)
        try:
            scenario_def = get_scenario(req.scenario or "")
        except KeyError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        rid = req.run_id.strip() if req.run_id else f"run_{uuid.uuid4().hex[:8]}"
        if not rid:
            rid = f"run_{uuid.uuid4().hex[:8]}"

        existing = await run_in_threadpool(runtime.store.get_run, rid)
        if existing is not None:
            raise HTTPException(status_code=409, detail=f"Run '{rid}' already exists.")

        initial_db = scenario_def.build_initial_db()
        user_prompt = req.user_prompt or scenario_def.user_prompt

        def _execute_run() -> dict[str, Any]:
            runtime.hub.mark_active(rid)
            try:
                return runtime.runner.start_run(
                    scenario_name=scenario_def.id,
                    user_prompt=user_prompt,
                    initial_db_state=initial_db,
                    mode=req.mode,
                    run_id=rid,
                    on_event=lambda etype, payload: runtime.hub.publish(rid, etype, payload),
                )
            except Exception as exc:
                runtime.hub.publish(
                    rid,
                    "run_error",
                    {"run_id": rid, "error": str(exc)},
                )
                raise
            finally:
                runtime.hub.mark_inactive(rid)

        if req.background:
            thread = threading.Thread(target=_execute_run, daemon=True)
            thread.start()
            return {
                "run_id": rid,
                "status": "running",
                "scenario": scenario_def.id,
                "scenario_name": scenario_def.id,
                "mode": req.mode,
            }

        result = await run_in_threadpool(_execute_run)
        run_dict = result["run"]
        return {
            "run_id": run_dict["run_id"],
            "status": run_dict["status"],
            "scenario": run_dict["scenario_name"],
            "scenario_name": run_dict["scenario_name"],
            "mode": run_dict["mode"],
            "run": run_dict,
            "steps": result["steps"],
            "tripped_step": result.get("tripped_step"),
            "blame": result.get("blame"),
            "final_reply": result.get("final_reply"),
            "initial_db_state": initial_db,
            "db_state": result.get("db_state"),
        }

    @fastapi_app.get("/api/runs/{run_id}")
    async def api_get_run(run_id: str) -> dict[str, Any]:
        runtime = _get_runtime(fastapi_app)
        try:
            return await run_in_threadpool(_serialize_run_detail, runtime, run_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=f"Run not found: {run_id}") from exc

    @fastapi_app.post("/api/runs/{run_id}/approve")
    async def api_approve_run(
        run_id: str,
        req: ApproveRequest = Body(default_factory=ApproveRequest),
    ) -> dict[str, Any]:
        runtime = _get_runtime(fastapi_app)

        def _execute_approve() -> dict[str, Any]:
            with runtime.get_run_lock(run_id):
                run = runtime.store.get_run(run_id)
                if run is None:
                    raise KeyError(f"Run not found: {run_id}")
                if run.status == "aborted":
                    raise PermissionError(f"Run '{run_id}' has already been aborted.")

                step_index = req.step_index
                if step_index is None:
                    steps = runtime.store.get_steps(run_id)
                    tripped = next(
                        (s for s in reversed(steps) if s.status == "tripped"), None
                    )
                    if tripped is None:
                        raise ValueError(f"Run '{run_id}' has no tripped step awaiting approval.")
                    step_index = tripped.step_index

                runtime.hub.mark_active(run_id)
                try:
                    return runtime.replay_engine.approve_and_resume(
                        run_id=run_id,
                        step_index=step_index,
                        on_event=lambda etype, payload: runtime.hub.publish(
                            run_id, etype, payload
                        ),
                    )
                finally:
                    runtime.hub.mark_inactive(run_id)

        try:
            result = await run_in_threadpool(_execute_approve)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        run_dict = result["run"]
        return {
            "run_id": run_dict["run_id"],
            "status": run_dict["status"],
            "run": run_dict,
            "steps": result["steps"],
            "tripped_step": result.get("tripped_step"),
            "blame": result.get("blame"),
            "final_reply": result.get("final_reply"),
            "db_state": result.get("db_state"),
        }

    @fastapi_app.post("/api/runs/{run_id}/abort")
    async def api_abort_run(run_id: str) -> dict[str, Any]:
        runtime = _get_runtime(fastapi_app)

        def _execute_abort() -> dict[str, Any]:
            with runtime.get_run_lock(run_id):
                aborted = runtime.replay_engine.abort_run(run_id)
                runtime.hub.publish(
                    run_id,
                    "run_aborted",
                    {"run_id": aborted.run_id, "status": aborted.status},
                )
                return aborted.to_dict()

        try:
            run_dict = await run_in_threadpool(_execute_abort)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

        return {
            "run_id": run_dict["run_id"],
            "status": run_dict["status"],
            "run": run_dict,
        }

    @fastapi_app.post("/api/runs/{run_id}/patch-resume")
    async def api_patch_resume(
        run_id: str,
        req: PatchResumeRequest,
    ) -> dict[str, Any]:
        runtime = _get_runtime(fastapi_app)

        def _execute_patch_resume() -> dict[str, Any]:
            with runtime.get_run_lock(run_id):
                forked_ids: list[str] = []

                def _on_fork_event(event_type: str, payload: dict[str, Any]) -> None:
                    if event_type == "run_forked":
                        new_rid = payload["new_run_id"]
                        forked_ids.append(new_rid)
                        runtime.hub.mark_active(new_rid)
                        runtime.hub.publish(run_id, "run_forked", payload)

                        fork_run = runtime.store.get_run(new_rid)
                        if fork_run is not None:
                            runtime.hub.publish(new_rid, "run_started", fork_run.to_dict())
                        runtime.hub.publish(new_rid, "run_forked", payload)
                        for copied_step in runtime.store.get_steps(new_rid):
                            runtime.hub.publish(new_rid, "step_added", copied_step.to_dict())
                        return

                    target_rid = forked_ids[0] if forked_ids else payload.get("run_id", run_id)
                    runtime.hub.publish(target_rid, event_type, payload)

                try:
                    return runtime.replay_engine.patch_and_resume(
                        run_id=run_id,
                        target_step=req.target_step,
                        patched_output=req.patched_output,
                        on_event=_on_fork_event,
                    )
                finally:
                    for fid in forked_ids:
                        runtime.hub.mark_inactive(fid)

        try:
            result = await run_in_threadpool(_execute_patch_resume)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        new_run = result["run"]
        return {
            "new_run_id": new_run["run_id"],
            "run_id": new_run["run_id"],
            "parent_run_id": new_run.get("parent_run_id"),
            "forked_from_step": new_run.get("forked_from_step"),
            "status": new_run["status"],
            "run": new_run,
            "steps": result["steps"],
            "tripped_step": result.get("tripped_step"),
            "blame": result.get("blame"),
            "final_reply": result.get("final_reply"),
            "db_state": result.get("db_state"),
        }

    @fastapi_app.websocket("/ws/runs/{run_id}")
    async def ws_run_events(websocket: WebSocket, run_id: str) -> None:
        runtime = _get_runtime(fastapi_app)
        await websocket.accept()

        loop = asyncio.get_running_loop()
        history, queue, is_active = runtime.hub.subscribe(run_id, loop)

        recv_task: asyncio.Task[str] | None = None
        queue_task: asyncio.Task[dict[str, Any]] | None = None
        try:
            if not history and not is_active:
                history = await run_in_threadpool(
                    runtime.hub.synthesize_history_from_store,
                    runtime.store,
                    run_id,
                )

            for past_event in history:
                await websocket.send_json(past_event)

            recv_task = asyncio.create_task(websocket.receive_text())
            queue_task = asyncio.create_task(queue.get())

            while True:
                done, _ = await asyncio.wait(
                    {recv_task, queue_task},
                    return_when=asyncio.FIRST_COMPLETED,
                )
                if recv_task in done:
                    try:
                        client_msg = recv_task.result()
                    except WebSocketDisconnect:
                        break
                    if client_msg.strip().lower() == "ping":
                        await websocket.send_json(
                            _make_event_envelope(run_id, "pong", {})
                        )
                    recv_task = asyncio.create_task(websocket.receive_text())

                if queue_task in done:
                    event = queue_task.result()
                    await websocket.send_json(event)
                    queue_task = asyncio.create_task(queue.get())
        except WebSocketDisconnect:
            pass
        finally:
            for task in (recv_task, queue_task):
                if task is not None and not task.done():
                    task.cancel()
            pending = [t for t in (recv_task, queue_task) if t is not None]
            if pending:
                await asyncio.gather(*pending, return_exceptions=True)
            runtime.hub.unsubscribe(run_id, queue)

    return fastapi_app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.main:app", host="0.0.0.0", port=8000, reload=True)
