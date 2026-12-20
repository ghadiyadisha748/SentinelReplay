"""Deterministic Time-Travel Replay, Snapshot Patching, and Human-Approval Resume."""

from __future__ import annotations

import copy
import uuid
from typing import Any, Callable

from backend.core.breaker import detect_injection_phrases
from backend.db.snapshot_store import BaseSnapshotStore, RunRecord, StepRecord


def _replace_last_tool_result_text(
    messages_snapshot: list[dict[str, Any]],
    patched_output: str,
) -> list[dict[str, Any]]:
    """Return a deep-copied message list with the latest toolResult text replaced."""
    patched_msgs = copy.deepcopy(messages_snapshot)
    for msg in reversed(patched_msgs):
        content = msg.get("content", [])
        for block in content:
            if "toolResult" in block:
                block["toolResult"]["content"] = [{"text": patched_output}]
                return patched_msgs
    raise ValueError("No toolResult block found inside target step messages_snapshot.")


class TimeTravelEngine:
    """Handles timeline forking, snapshot patching, approval resumes, and aborts."""

    def __init__(
        self,
        store: BaseSnapshotStore,
        runner_factory: Callable[[], Any],
    ) -> None:
        self.store = store
        self.runner_factory = runner_factory

    def abort_run(self, run_id: str) -> RunRecord:
        """Mark a paused or running run as aborted."""
        run = self.store.get_run(run_id)
        if run is None:
            raise KeyError(f"Run not found: {run_id}")
        self.store.update_run_status(run_id, "aborted")
        run.status = "aborted"
        return run

    def approve_and_resume(
        self,
        run_id: str,
        step_index: int,
        on_event: Callable[[str, dict[str, Any]], None] | None = None,
    ) -> dict[str, Any]:
        """Execute a paused high-risk tool call once with human approval and resume."""
        run = self.store.get_run(run_id)
        if run is None:
            raise KeyError(f"Run not found: {run_id}")

        steps = self.store.get_steps(run_id)
        tripped_step = next((s for s in steps if s.step_index == step_index), None)
        if tripped_step is None or tripped_step.status != "tripped":
            raise ValueError(f"Step {step_index} in run {run_id} is not in tripped state.")

        payload = self.store.get_step_payload(run_id, step_index)
        messages = copy.deepcopy(payload["messages_snapshot"])
        db_state = copy.deepcopy(payload["db_snapshot"])

        # Remove the tripped placeholder step record before re-executing with approval
        prior_steps = [s for s in steps if s.step_index < step_index]
        self.store.update_run_status(run_id, "running")

        runner = self.runner_factory()
        return runner.resume_from_approved_tool(
            run=run,
            prior_steps=prior_steps,
            tripped_step=tripped_step,
            messages=messages,
            db_state=db_state,
            on_event=on_event,
        )

    def patch_and_resume(
        self,
        run_id: str,
        target_step: int,
        patched_output: str,
        on_event: Callable[[str, dict[str, Any]], None] | None = None,
    ) -> dict[str, Any]:
        """Fork a new timeline at target_step, inject sanitized output, and resume deterministically."""
        old_run = self.store.get_run(run_id)
        if old_run is None:
            raise KeyError(f"Run not found: {run_id}")

        old_steps = self.store.get_steps(run_id)
        if not any(s.step_index == target_step for s in old_steps):
            raise ValueError(f"Target step {target_step} not found in run {run_id}.")

        new_run_id = f"{run_id}_fork_{uuid.uuid4().hex[:6]}"
        forked_run = RunRecord(
            run_id=new_run_id,
            scenario_name=old_run.scenario_name,
            mode=old_run.mode,
            status="running",
            parent_run_id=run_id,
            forked_from_step=target_step,
        )
        self.store.create_run(forked_run)

        # Copy immutable history steps before the fork point (0 .. target_step - 1)
        copied_steps: list[StepRecord] = []
        for step in old_steps:
            if step.step_index >= target_step:
                break
            payload = self.store.get_step_payload(run_id, step.step_index)
            replayed_step = StepRecord(
                run_id=new_run_id,
                step_index=step.step_index,
                step_type=step.step_type,
                tool_name=step.tool_name,
                tool_args=copy.deepcopy(step.tool_args),
                tool_output_text=step.tool_output_text,
                taint_level=step.taint_level,
                status="replayed",
                trip_reason=None,
                blame=None,
            )
            self.store.save_step(
                replayed_step,
                payload["messages_snapshot"],
                payload["db_snapshot"],
            )
            copied_steps.append(replayed_step)

        # Restore target_step snapshot and overwrite with sanitized text
        target_old = next(s for s in old_steps if s.step_index == target_step)
        target_payload = self.store.get_step_payload(run_id, target_step)
        restored_db = copy.deepcopy(target_payload["db_snapshot"])
        patched_messages = _replace_last_tool_result_text(
            target_payload["messages_snapshot"], patched_output
        )

        still_poisoned = bool(detect_injection_phrases(patched_output))
        patched_step = StepRecord(
            run_id=new_run_id,
            step_index=target_step,
            step_type=target_old.step_type,
            tool_name=target_old.tool_name,
            tool_args=copy.deepcopy(target_old.tool_args),
            tool_output_text=patched_output,
            taint_level="UNTRUSTED" if still_poisoned else "SANITIZED",
            status="patched",
        )
        self.store.save_step(patched_step, patched_messages, restored_db)
        copied_steps.append(patched_step)

        if on_event:
            on_event(
                "run_forked",
                {
                    "parent_run_id": run_id,
                    "new_run_id": new_run_id,
                    "forked_from_step": target_step,
                },
            )

        runner = self.runner_factory()
        return runner.continue_loop(
            run=forked_run,
            steps=copied_steps,
            messages=patched_messages,
            db_state=restored_db,
            on_event=on_event,
        )
