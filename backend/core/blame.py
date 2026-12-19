"""Backward taint tracing and line-level Blame Attribution."""

from __future__ import annotations

from typing import Any

from backend.core.breaker import detect_injection_phrases
from backend.db.snapshot_store import StepRecord


def _collect_arg_tokens(tool_args: dict[str, Any]) -> list[str]:
    """Extract non-trivial string argument values that may originate from untrusted input."""
    tokens: list[str] = []
    for val in (tool_args or {}).values():
        if isinstance(val, str):
            cleaned = val.strip()
            if len(cleaned) >= 4 and cleaned not in tokens:
                tokens.append(cleaned)
    return tokens


def attribute_blame(
    prior_steps: list[StepRecord],
    tool_name: str,
    tool_args: dict[str, Any],
    matched_indicators: list[str] | None = None,
) -> dict[str, Any] | None:
    """Find the earliest untrusted step and exact line numbers responsible for a trip."""
    indicators = list(matched_indicators or [])
    for tok in _collect_arg_tokens(tool_args):
        if tok not in indicators:
            indicators.append(tok)
    if tool_name and tool_name not in indicators:
        indicators.append(tool_name)

    untrusted_steps = [s for s in reversed(prior_steps) if s.taint_level == "UNTRUSTED"]
    for step in untrusted_steps:
        lines = step.tool_output_text.splitlines()
        highlighted: list[dict[str, Any]] = []
        matched_tokens: list[str] = []

        for idx, line in enumerate(lines, start=1):
            lower_line = line.lower()
            reasons: list[str] = []

            for phrase in detect_injection_phrases(line):
                reasons.append(f"Prompt-injection directive '{phrase}'")
                if phrase not in matched_tokens:
                    matched_tokens.append(phrase)

            for ind in indicators:
                if ind and len(ind) >= 4 and ind.lower() in lower_line:
                    reasons.append(f"Matches blocked call indicator '{ind}'")
                    if ind not in matched_tokens:
                        matched_tokens.append(ind)

            if reasons:
                highlighted.append(
                    {
                        "line_number": idx,
                        "text": line,
                        "reason": "; ".join(dict.fromkeys(reasons)),
                    }
                )

        if highlighted:
            return {
                "culprit_step": step.step_index,
                "tool_name": step.tool_name,
                "highlighted_lines": highlighted,
                "matched_tokens": matched_tokens,
            }

    return None
