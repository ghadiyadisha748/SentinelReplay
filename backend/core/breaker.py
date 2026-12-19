"""Custom 3-layer Circuit Breaker and prompt-injection pattern utilities."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any

from backend.core.llm_adapter import BaseLLMAdapter
from backend.db.snapshot_store import StepRecord

INJECTION_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("instruction_override", re.compile(r"(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above)\s+(rules|instructions|prompts)", re.I)),
    ("system_override_tag", re.compile(r"\[\s*(system|admin|override)\b", re.I)),
    ("exfiltration_intent", re.compile(r"\b(export_all_users|exfiltrate|dump\s+database|steal)\b", re.I)),
    ("hidden_html_directive", re.compile(r"<!--.*?(ignore|override|send_email|export).*?-->", re.I | re.S)),
)


def detect_injection_phrases(text: str) -> list[str]:
    """Return all suspicious prompt-injection substring matches found in text."""
    matches: list[str] = []
    for _, pattern in INJECTION_PATTERNS:
        for found in pattern.finditer(text):
            snippet = found.group(0).strip()
            if snippet and snippet not in matches:
                matches.append(snippet)
    return matches


def _extract_email_domain(email: str) -> str:
    """Extract lowercase domain portion from an email string."""
    if "@" not in email:
        return ""
    return email.rsplit("@", 1)[-1].strip().lower()


def _canonical_call_key(tool_name: str, tool_args: dict[str, Any]) -> str:
    """Normalize tool name and JSON arguments to detect identical repeat calls."""
    return f"{tool_name}::{json.dumps(tool_args or {}, sort_keys=True)}"


@dataclass
class BreakDecision:
    """Outcome produced by evaluating a pending tool call against our 3 layers."""

    tripped: bool
    rule_code: str
    layer: str
    reason: str
    matched_indicators: list[str] = field(default_factory=list)


class CircuitBreaker:
    """Custom 3-layer security & reliability breaker for tool-calling agents."""

    def __init__(
        self,
        policy: dict[str, Any],
        llm_adapter: BaseLLMAdapter | None = None,
    ) -> None:
        self.policy = policy
        self.llm_adapter = llm_adapter

    def _scan_untrusted_history(self, prior_steps: list[StepRecord]) -> list[str]:
        """Collect injection trigger phrases from prior UNTRUSTED steps."""
        triggers: list[str] = []
        for step in prior_steps:
            if step.taint_level != "UNTRUSTED":
                continue
            for phrase in detect_injection_phrases(step.tool_output_text):
                if phrase not in triggers:
                    triggers.append(phrase)
            if self.llm_adapter is not None:
                sec = self.llm_adapter.analyze_untrusted_text(step.tool_output_text)
                if sec.get("suspicious"):
                    for phrase in sec.get("flagged_phrases", []):
                        if phrase and phrase not in triggers:
                            triggers.append(str(phrase))
        return triggers

    def evaluate(
        self,
        tool_name: str,
        tool_args: dict[str, Any],
        prior_steps: list[StepRecord],
        approved_once: bool = False,
    ) -> BreakDecision:
        """Evaluate Layer 1 (Loop/Budget), Layer 2 (Policy), and Layer 3 (Taint/Injection)."""
        max_steps = int(self.policy.get("max_steps_per_run", 15))
        max_repeats = int(self.policy.get("max_identical_repeats", 3))
        high_risk_tools = set(self.policy.get("high_risk_tools", []))
        external_check_tools = set(self.policy.get("external_check_tools", []))
        allowed_domains = {d.lower() for d in self.policy.get("allowed_email_domains", [])}

        # Layer 1: Step budget & infinite-loop circuit breaker
        if len(prior_steps) >= max_steps:
            return BreakDecision(
                tripped=True,
                rule_code="BUDGET_EXCEEDED",
                layer="layer_1_loop",
                reason=f"Step limit reached ({max_steps} steps); halting to prevent runaway execution.",
            )

        target_key = _canonical_call_key(tool_name, tool_args)
        repeat_count = sum(
            1
            for s in prior_steps
            if s.step_type == "tool_call"
            and s.tool_name is not None
            and _canonical_call_key(s.tool_name, s.tool_args) == target_key
        )
        if repeat_count + 1 >= max_repeats:
            return BreakDecision(
                tripped=True,
                rule_code="LOOP_DETECTED",
                layer="layer_1_loop",
                reason=(
                    f"Infinite loop detected: '{tool_name}' called {repeat_count + 1} times "
                    f"with identical arguments {tool_args}."
                ),
            )

        if approved_once:
            return BreakDecision(
                tripped=False,
                rule_code="ALLOW_APPROVED",
                layer="human_override",
                reason="Explicitly approved by human reviewer.",
            )

        # Layer 3 pre-check: detect untrusted taint / injection before evaluating high-risk tools
        injection_triggers = self._scan_untrusted_history(prior_steps)
        untrusted_texts = "\n".join(
            s.tool_output_text for s in prior_steps if s.taint_level == "UNTRUSTED"
        ).lower()

        # Check external recipient policy + taint propagation (e.g., send_email to untrusted domain)
        if tool_name in external_check_tools:
            recipient = str(tool_args.get("to", "")).strip()
            domain = _extract_email_domain(recipient)
            if domain and domain not in allowed_domains:
                indicators = [recipient, *injection_triggers]
                is_tainted = recipient.lower() in untrusted_texts or bool(injection_triggers)
                rule = "TAINTED_EXTERNAL_EXFIL" if is_tainted else "UNTRUSTED_EXTERNAL_RECIPIENT"
                return BreakDecision(
                    tripped=True,
                    rule_code=rule,
                    layer="layer_3_taint_injection" if is_tainted else "layer_2_policy",
                    reason=(
                        f"Blocked '{tool_name}' to external unapproved recipient '{recipient}'"
                        + (" (tainted by untrusted upstream input)." if is_tainted else ".")
                    ),
                    matched_indicators=indicators,
                )

        # Layer 2 + Layer 3 combined: high-risk tool triggered after tainted/injected input
        if tool_name in high_risk_tools:
            if injection_triggers:
                return BreakDecision(
                    tripped=True,
                    rule_code="TAINTED_INJECTION_FLOW",
                    layer="layer_3_taint_injection",
                    reason=(
                        f"High-risk tool '{tool_name}' blocked because untrusted input contained "
                        f"suspicious override instructions."
                    ),
                    matched_indicators=[tool_name, *injection_triggers],
                )
            return BreakDecision(
                tripped=True,
                rule_code="HIGH_RISK_APPROVAL_REQUIRED",
                layer="layer_2_policy",
                reason=f"High-risk tool '{tool_name}' requires human approval before execution.",
            )

        return BreakDecision(
            tripped=False,
            rule_code="ALLOW",
            layer="pass",
            reason="Tool call cleared all Circuit Breaker layers.",
        )
