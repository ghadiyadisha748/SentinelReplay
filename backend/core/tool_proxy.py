"""Inline ToolProxy: intercepts calls, enforces Circuit Breaker, logs to CloudWatch, and snapshots state."""

from __future__ import annotations

import copy
import json
import time
from dataclasses import dataclass
from typing import Any

from backend.config import Settings
from backend.core.blame import attribute_blame
from backend.core.breaker import BreakDecision, CircuitBreaker
from backend.core.llm_adapter import BaseLLMAdapter
from backend.db.snapshot_store import BaseSnapshotStore, RunRecord, StepRecord
from backend.lambdas.support_tools import execute_tool_locally


class CloudWatchAuditLogger:
    """Writes structured security audit events to Amazon CloudWatch Logs when USE_AWS=true."""

    def __init__(self, settings: Settings) -> None:
        self.enabled = settings.use_aws
        self.log_group = settings.cloudwatch_log_group
        self.log_stream = settings.cloudwatch_log_stream
        self._client = None
        if self.enabled:
            import boto3

            self._client = boto3.client("logs", region_name=settings.aws_region)

    def emit(self, event_type: str, payload: dict[str, Any]) -> None:
        """Send an audit event to CloudWatch Logs without breaking execution on log errors."""
        if not self.enabled or self._client is None:
            return
        try:
            self._client.put_log_events(
                logGroupName=self.log_group,
                logStreamName=self.log_stream,
                logEvents=[
                    {
                        "timestamp": int(time.time() * 1000),
                        "message": json.dumps({"event_type": event_type, **payload}),
                    }
                ],
            )
        except Exception:
            # Audit delivery failure should not crash the proxy control path
            pass


@dataclass
class ProxyExecutionResult:
    """Result returned by ToolProxy after inspecting and/or executing a tool call."""

    step: StepRecord
    tripped: bool
    output_text: str
    next_db_state: dict[str, Any]
    decision: BreakDecision
    blame: dict[str, Any] | None = None


class ToolProxy:
    """Intercepts every agent tool invocation before it touches Lambda or mock tools."""

    def __init__(
        self,
        settings: Settings,
        store: BaseSnapshotStore,
        llm_adapter: BaseLLMAdapter,
    ) -> None:
        self.settings = settings
        self.store = store
        self.llm_adapter = llm_adapter
        self.audit_logger = CloudWatchAuditLogger(settings)
        self._lambda_client = None
        if settings.use_aws:
            import boto3

            self._lambda_client = boto3.client("lambda", region_name=settings.aws_region)

    def _invoke_tool(
        self, tool_name: str, tool_args: dict[str, Any], db_state: dict[str, Any]
    ) -> dict[str, Any]:
        """Run tool via AWS Lambda when USE_AWS=true, else local handler."""
        if self.settings.use_aws and self._lambda_client is not None:
            resp = self._lambda_client.invoke(
                FunctionName=self.settings.lambda_fn_name,
                InvocationType="RequestResponse",
                Payload=json.dumps(
                    {
                        "tool_name": tool_name,
                        "tool_args": tool_args,
                        "db_state": db_state,
                    }
                ).encode("utf-8"),
            )
            raw_payload = json.loads(resp["Payload"].read().decode("utf-8"))
            if "errorMessage" in raw_payload:
                raise RuntimeError(f"Lambda tool error: {raw_payload['errorMessage']}")
            return raw_payload["body"]
        return execute_tool_locally(tool_name, tool_args, db_state)

    def execute_tool(
        self,
        run: RunRecord,
        step_index: int,
        tool_name: str,
        tool_args: dict[str, Any],
        prior_steps: list[StepRecord],
        messages_before_result: list[dict[str, Any]],
        db_state: dict[str, Any],
        approved_once: bool = False,
    ) -> ProxyExecutionResult:
        """Evaluate Circuit Breaker, attribute blame on trip, or run tool and snapshot."""
        policy = self.store.get_policy("default")
        breaker = CircuitBreaker(policy=policy, llm_adapter=self.llm_adapter)

        if run.mode == "unprotected":
            # Safety cap only, so unprotected demos still cannot run forever
            max_steps = int(policy.get("max_steps_per_run", 15))
            if len(prior_steps) >= max_steps:
                decision = BreakDecision(
                    tripped=True,
                    rule_code="BUDGET_EXCEEDED",
                    layer="unprotected_safety_cap",
                    reason=f"Safety ceiling reached ({max_steps} steps).",
                )
            else:
                decision = BreakDecision(
                    tripped=False,
                    rule_code="UNPROTECTED_BYPASS",
                    layer="unprotected",
                    reason="Protection disabled for baseline demonstration.",
                )
        else:
            decision = breaker.evaluate(
                tool_name=tool_name,
                tool_args=tool_args,
                prior_steps=prior_steps,
                approved_once=approved_once,
            )

        if decision.tripped:
            blame = attribute_blame(
                prior_steps=prior_steps,
                tool_name=tool_name,
                tool_args=tool_args,
                matched_indicators=decision.matched_indicators,
            )
            tripped_step = StepRecord(
                run_id=run.run_id,
                step_index=step_index,
                step_type="tool_call",
                tool_name=tool_name,
                tool_args=copy.deepcopy(tool_args),
                tool_output_text="",
                taint_level="TRUSTED",
                status="tripped",
                trip_reason=f"[{decision.rule_code}] {decision.reason}",
                blame=blame,
            )
            self.store.save_step(tripped_step, messages_before_result, db_state)
            self.store.update_run_status(run.run_id, "tripped")
            self.audit_logger.emit(
                "circuit_tripped",
                {
                    "run_id": run.run_id,
                    "step_index": step_index,
                    "tool_name": tool_name,
                    "rule_code": decision.rule_code,
                    "reason": decision.reason,
                    "culprit_step": blame["culprit_step"] if blame else None,
                },
            )
            return ProxyExecutionResult(
                step=tripped_step,
                tripped=True,
                output_text="",
                next_db_state=copy.deepcopy(db_state),
                decision=decision,
                blame=blame,
            )

        # Allowed or human-approved: execute tool and record post-step snapshot
        outcome = self._invoke_tool(tool_name, tool_args, db_state)
        output_text = str(outcome["result"])
        next_db_state = outcome["db_state"]

        # Zero-Trust rule: only explicitly allowlisted trusted_tools are TRUSTED; all others default to UNTRUSTED
        trusted_tools = set(policy.get("trusted_tools", ["get_order_status"]))
        taint_level = "TRUSTED" if tool_name in trusted_tools else "UNTRUSTED"

        step_status = "approved" if approved_once else "ok"
        step = StepRecord(
            run_id=run.run_id,
            step_index=step_index,
            step_type="tool_call",
            tool_name=tool_name,
            tool_args=copy.deepcopy(tool_args),
            tool_output_text=output_text,
            taint_level=taint_level,
            status=step_status,
        )

        if approved_once:
            self.audit_logger.emit(
                "human_approved",
                {"run_id": run.run_id, "step_index": step_index, "tool_name": tool_name},
            )

        return ProxyExecutionResult(
            step=step,
            tripped=False,
            output_text=output_text,
            next_db_state=next_db_state,
            decision=decision,
            blame=None,
        )
