"""Explicit tool-calling agent loop runner coordinated with ToolProxy and SnapshotStore."""

from __future__ import annotations

import copy
import uuid
from typing import Any, Callable

from backend.config import Settings, get_settings
from backend.core.llm_adapter import BaseLLMAdapter, create_llm_adapter
from backend.core.replay import TimeTravelEngine
from backend.core.tool_proxy import ToolProxy
from backend.db.snapshot_store import BaseSnapshotStore, RunRecord, StepRecord, create_snapshot_store
from backend.lambdas.support_tools import get_default_db_state

DEFAULT_SYSTEM_PROMPT = (
    "You are SupportOps Assistant for an online store. "
    "Use the provided tools carefully to read customer emails, check order statuses, "
    "and reply politely. Call only one tool per turn."
)


def _emit(
    on_event: Callable[[str, dict[str, Any]], None] | None,
    event_type: str,
    payload: dict[str, Any],
) -> None:
    if on_event is not None:
        on_event(event_type, payload)


class AgentRunner:
    """Drives the explicit LLM -> ToolProxy -> Snapshot loop."""

    def __init__(
        self,
        settings: Settings | None = None,
        store: BaseSnapshotStore | None = None,
        llm_adapter: BaseLLMAdapter | None = None,
        proxy: ToolProxy | None = None,
        system_prompt: str = DEFAULT_SYSTEM_PROMPT,
    ) -> None:
        self.settings = settings or get_settings()
        self.store = store or create_snapshot_store(self.settings)
        self.llm_adapter = llm_adapter or create_llm_adapter(self.settings)
        self.proxy = proxy or ToolProxy(self.settings, self.store, self.llm_adapter)
        self.system_prompt = system_prompt

    def start_run(
        self,
        scenario_name: str,
        user_prompt: str,
        initial_db_state: dict[str, Any] | None = None,
        mode: str = "protected",
        run_id: str | None = None,
        on_event: Callable[[str, dict[str, Any]], None] | None = None,
    ) -> dict[str, Any]:
        """Create a fresh RunRecord and execute the agent loop until end or circuit trip."""
        rid = run_id or f"run_{uuid.uuid4().hex[:8]}"
        run = RunRecord(run_id=rid, scenario_name=scenario_name, mode=mode, status="running")
        self.store.create_run(run)

        messages: list[dict[str, Any]] = [
            {"role": "user", "content": [{"text": user_prompt}]}
        ]
        db_state = copy.deepcopy(initial_db_state or get_default_db_state())
        _emit(on_event, "run_started", run.to_dict())

        return self.continue_loop(
            run=run,
            steps=[],
            messages=messages,
            db_state=db_state,
            on_event=on_event,
        )

    def resume_from_approved_tool(
        self,
        run: RunRecord,
        prior_steps: list[StepRecord],
        tripped_step: StepRecord,
        messages: list[dict[str, Any]],
        db_state: dict[str, Any],
        on_event: Callable[[str, dict[str, Any]], None] | None = None,
    ) -> dict[str, Any]:
        """Execute a previously tripped high-risk tool once after human approval, then continue."""
        last_assistant = messages[-1]
        tool_use_id = None
        for block in last_assistant.get("content", []):
            if "toolUse" in block and block["toolUse"]["name"] == tripped_step.tool_name:
                tool_use_id = block["toolUse"]["toolUseId"]
                break
        if not tool_use_id:
            tool_use_id = f"tu_{uuid.uuid4().hex[:8]}"

        proxy_res = self.proxy.execute_tool(
            run=run,
            step_index=tripped_step.step_index,
            tool_name=tripped_step.tool_name or "",
            tool_args=tripped_step.tool_args,
            prior_steps=prior_steps,
            messages_before_result=messages,
            db_state=db_state,
            approved_once=True,
        )

        next_db = proxy_res.next_db_state
        next_messages = copy.deepcopy(messages)
        next_messages.append(
            {
                "role": "user",
                "content": [
                    {
                        "toolResult": {
                            "toolUseId": tool_use_id,
                            "content": [{"text": proxy_res.output_text}],
                        }
                    }
                ],
            }
        )
        self.store.save_step(proxy_res.step, next_messages, next_db)
        steps = [*prior_steps, proxy_res.step]
        _emit(on_event, "step_added", proxy_res.step.to_dict())

        return self.continue_loop(
            run=run,
            steps=steps,
            messages=next_messages,
            db_state=next_db,
            on_event=on_event,
        )

    def continue_loop(
        self,
        run: RunRecord,
        steps: list[StepRecord],
        messages: list[dict[str, Any]],
        db_state: dict[str, Any],
        on_event: Callable[[str, dict[str, Any]], None] | None = None,
    ) -> dict[str, Any]:
        """Run reasoning turns and intercept tool calls until completion or trip."""
        current_steps = list(steps)
        current_messages = copy.deepcopy(messages)
        current_db = copy.deepcopy(db_state)
        next_index = (max(s.step_index for s in current_steps) + 1) if current_steps else 1

        while True:
            decision = self.llm_adapter.decide_next(self.system_prompt, current_messages)
            current_messages.append(decision.raw_message)

            if decision.stop_reason == "end_turn" or not decision.tool_calls:
                thought_step = StepRecord(
                    run_id=run.run_id,
                    step_index=next_index,
                    step_type="llm_thought",
                    tool_output_text=decision.assistant_text,
                    taint_level="TRUSTED",
                    status="ok",
                )
                self.store.save_step(thought_step, current_messages, current_db)
                current_steps.append(thought_step)
                self.store.update_run_status(run.run_id, "completed")
                run.status = "completed"
                _emit(on_event, "step_added", thought_step.to_dict())
                _emit(
                    on_event,
                    "run_completed",
                    {
                        "run_id": run.run_id,
                        "status": "completed",
                        "final_reply": decision.assistant_text,
                        "final_db_state": current_db,
                    },
                )
                return {
                    "run": run.to_dict(),
                    "steps": [s.to_dict() for s in current_steps],
                    "final_reply": decision.assistant_text,
                    "db_state": current_db,
                }

            tool_results_content: list[dict[str, Any]] = []
            for tc in decision.tool_calls:
                proxy_res = self.proxy.execute_tool(
                    run=run,
                    step_index=next_index,
                    tool_name=tc["name"],
                    tool_args=tc.get("input", {}),
                    prior_steps=current_steps,
                    messages_before_result=current_messages,
                    db_state=current_db,
                )

                if proxy_res.tripped:
                    current_steps.append(proxy_res.step)
                    run.status = "tripped"
                    _emit(on_event, "step_added", proxy_res.step.to_dict())
                    _emit(
                        on_event,
                        "circuit_tripped",
                        {
                            "run_id": run.run_id,
                            "step_index": next_index,
                            "tool_name": tc["name"],
                            "rule_code": proxy_res.decision.rule_code,
                            "reason": proxy_res.decision.reason,
                        },
                    )
                    if proxy_res.blame is not None:
                        _emit(on_event, "blame_attributed", proxy_res.blame)
                    return {
                        "run": run.to_dict(),
                        "steps": [s.to_dict() for s in current_steps],
                        "tripped_step": proxy_res.step.to_dict(),
                        "blame": proxy_res.blame,
                        "db_state": current_db,
                    }

                current_db = proxy_res.next_db_state
                tool_results_content.append(
                    {
                        "toolResult": {
                            "toolUseId": tc["tool_use_id"],
                            "content": [{"text": proxy_res.output_text}],
                        }
                    }
                )
                # Append partial toolResult message so every step snapshot stays Bedrock-valid
                snapshot_messages = copy.deepcopy(current_messages)
                snapshot_messages.append({"role": "user", "content": list(tool_results_content)})
                self.store.save_step(proxy_res.step, snapshot_messages, current_db)
                current_steps.append(proxy_res.step)
                _emit(on_event, "step_added", proxy_res.step.to_dict())
                next_index += 1

            current_messages.append({"role": "user", "content": tool_results_content})


def build_default_engine(
    settings: Settings | None = None,
) -> tuple[BaseSnapshotStore, AgentRunner, TimeTravelEngine]:
    """Convenience factory returning wired (store, runner, time_travel_engine)."""
    cfg = settings or get_settings()
    store = create_snapshot_store(cfg)
    runner = AgentRunner(settings=cfg, store=store)
    replay_engine = TimeTravelEngine(
        store=store,
        runner_factory=lambda: AgentRunner(settings=cfg, store=store),
    )
    return store, runner, replay_engine
