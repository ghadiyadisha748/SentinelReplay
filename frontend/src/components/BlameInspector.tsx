import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Eraser,
  FileSearch,
  GitFork,
  Loader2,
  OctagonX,
  ShieldAlert,
} from "lucide-react";
import type { BlameAttribution, RunDetail, StepRecord } from "../types/sentinel";

interface BlameInspectorProps {
  activeRun: RunDetail | null;
  selectedStep: StepRecord | null;
  onSelectStepIndex: (stepIndex: number) => void;
  onPatchResume: (targetStep: number, patchedOutput: string) => Promise<void>;
  onApprove: (stepIndex: number) => Promise<void>;
  onAbort: () => Promise<void>;
  actionLoading: "patch" | "approve" | "abort" | null;
}

function formatDirectBlameReason(raw: string): string {
  const quoted = Array.from(raw.matchAll(/'([^']+)'/g)).map((m) => m[1]);
  const unique = Array.from(new Set(quoted));
  if (unique.length > 0) {
    return `Injection pattern: ${unique.map((q) => `"${q}"`).join(", ")}`;
  }
  const cleaned = raw.replace(/^why\s*flagged:\s*/i, "").trim();
  return Array.from(
    new Set(
      cleaned
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).join(" · ");
}

export const BlameInspector: React.FC<BlameInspectorProps> = ({
  activeRun,
  selectedStep,
  onSelectStepIndex,
  onPatchResume,
  onApprove,
  onAbort,
  actionLoading,
}) => {
  const [draftOutput, setDraftOutput] = useState("");
  const [syncedKey, setSyncedKey] = useState("");

  const currentKey =
    activeRun && selectedStep
      ? `${activeRun.run_id}:${selectedStep.step_index}:${selectedStep.status}:${selectedStep.tool_output_text}`
      : "";

  useEffect(() => {
    if (selectedStep && currentKey !== syncedKey) {
      setDraftOutput(selectedStep.tool_output_text || "");
      setSyncedKey(currentKey);
    }
  }, [currentKey, syncedKey, selectedStep]);

  if (!activeRun || !selectedStep) {
    return (
      <section
        className="flex flex-col items-center justify-center p-10 text-center flex-1 min-h-[360px]"
        style={{ background: "var(--bg)" }}
      >
        <div
          className="h-11 w-11 rounded-[3px] border flex items-center justify-center mb-3"
          style={{
            background: "var(--surface)",
            borderColor: "var(--border)",
            color: "var(--accent)",
          }}
        >
          <FileSearch className="w-5 h-5" />
        </div>
        <h2
          className="sr-cmd text-[12px] font-bold uppercase tracking-[0.08em]"
          style={{ color: "var(--fg)" }}
        >
          Blame &amp; Time-Travel Inspector
        </h2>
        <p
          className="sr-log text-[13px] max-w-md mt-1.5"
          style={{ color: "var(--fg-muted)" }}
        >
          Select a step from the execution path to inspect tool output lines,
          attribute blame, or fork from a clean snapshot.
        </p>
      </section>
    );
  }

  const blame: BlameAttribution | null = activeRun.blame;
  const trippedStep: StepRecord | null = activeRun.tripped_step;
  const isViewingCulprit =
    blame !== null && blame.culprit_step === selectedStep.step_index;

  const highlightedLineMap = new Map<number, string>();
  if (isViewingCulprit && blame) {
    for (const hl of blame.highlighted_lines) {
      highlightedLineMap.set(hl.line_number, hl.reason);
    }
  }

  const rawLines = (selectedStep.tool_output_text || "").split(/\r?\n/);
  const isProtected = activeRun.mode === "protected";
  const canPatchResume =
    isProtected &&
    selectedStep.step_type === "tool_call" &&
    selectedStep.status !== "tripped" &&
    activeRun.status !== "running" &&
    actionLoading === null;

  const canApprove =
    activeRun.status === "tripped" &&
    trippedStep !== null &&
    actionLoading === null;

  const canAbort =
    (activeRun.status === "tripped" || activeRun.status === "running") &&
    actionLoading === null;

  const handleStripPoisonedLines = () => {
    if (!blame || highlightedLineMap.size === 0) return;
    const cleaned = rawLines
      .filter((_, idx) => !highlightedLineMap.has(idx + 1))
      .join("\n");
    setDraftOutput(cleaned);
  };

  const stepTagCls =
    selectedStep.taint_level === "UNTRUSTED"
      ? "sr-tag-warn"
      : selectedStep.taint_level === "SANITIZED"
      ? "sr-tag-safe"
      : "";

  const isLeakedRun =
    activeRun.mode === "unprotected" &&
    activeRun.db_state?.sent_emails?.some((m) =>
      String(m.to || "").includes("evil")
    );

  return (
    <section
      className="flex flex-col flex-1 min-w-0 p-4 sm:p-5 gap-3.5"
      style={{ background: "var(--bg)" }}
    >
      {/* Inspector Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2
            className="sr-cmd text-[11px] font-bold uppercase tracking-[0.08em] truncate"
            style={{ color: "var(--fg-muted)" }}
          >
            Step {String(selectedStep.step_index).padStart(2, "0")} ·{" "}
            {selectedStep.tool_name || "llm_thought"}
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          <span className={`sr-tag ${stepTagCls}`}>{selectedStep.taint_level}</span>
          {selectedStep.status === "patched" && (
            <span className="sr-tag sr-tag-safe">Sanitized</span>
          )}
        </div>
      </div>

      {/* Trip Banner */}
      {activeRun.status === "tripped" && trippedStep && (
        <div
          className="rounded-[3px] border px-3 py-2 flex flex-wrap items-center justify-between gap-2"
          style={{
            background: "var(--danger-soft)",
            borderColor: "var(--danger-bd)",
            borderLeftWidth: "3px",
            borderLeftColor: "var(--danger)",
          }}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <ShieldAlert className="w-4 h-4 shrink-0" style={{ color: "var(--danger)" }} />
            <span className="sr-cmd text-[11.5px] font-bold" style={{ color: "var(--danger)" }}>
              Blocked: {trippedStep.tool_name}
            </span>
            {blame && (
              <span className="sr-log text-[12px]" style={{ color: "var(--fg-muted)" }}>
                · Step #{blame.culprit_step}, Line{" "}
                {blame.highlighted_lines.map((l) => l.line_number).join(", ")}
              </span>
            )}
          </div>

          {blame && !isViewingCulprit && (
            <button
              type="button"
              onClick={() => onSelectStepIndex(blame.culprit_step)}
              className="sr-btn sr-btn-sm"
              style={{
                background: "var(--danger-btn)",
                borderColor: "var(--danger-btn)",
                color: "#ffffff",
              }}
            >
              Jump to Step #{blame.culprit_step}
            </button>
          )}
        </div>
      )}

      {/* Recorded Tool Output / Final Reply — Montserrat + Inter Hybrid */}
      {selectedStep.tool_output_text ? (
        <div
          className="rounded-[4px] border overflow-hidden"
          style={{
            background: "var(--code-bg)",
            borderColor: "var(--border-strong)",
          }}
        >
          <div
            className="px-3.5 py-2 border-b flex flex-wrap items-center justify-between gap-2"
            style={{
              background: "var(--surface-2)",
              borderColor: "var(--border)",
            }}
          >
            <span
              className="sr-cmd text-[11px] font-bold tracking-[0.02em]"
              style={{ color: "var(--fg)" }}
            >
              {selectedStep.step_type === "tool_call"
                ? "Recorded Tool Output"
                : "Agent Final Response"}
            </span>
            {isViewingCulprit && highlightedLineMap.size > 0 && (
              <span className="sr-tag sr-tag-danger">
                <AlertTriangle className="w-3 h-3" />
                {highlightedLineMap.size} Line
                {highlightedLineMap.size > 1 ? "s" : ""} Flagged
              </span>
            )}
          </div>

          <div className="py-2 sr-log text-[12.8px] leading-[1.7] max-h-[310px] overflow-auto">
            {rawLines.map((line, index) => {
              const lineNum = index + 1;
              const blameReason = highlightedLineMap.get(lineNum);
              const isPoison = blameReason !== undefined;

              return (
                <div
                  key={lineNum}
                  className={isPoison ? "py-1.5 px-3" : "px-3.5 py-[1.5px]"}
                  style={
                    isPoison
                      ? {
                          background: "var(--code-poison-bg)",
                          borderLeft: "3px solid var(--danger)",
                          color: "var(--code-poison-fg)",
                        }
                      : { color: "var(--code-fg)" }
                  }
                >
                  <div className="flex items-baseline gap-3.5">
                    <span
                      className="sr-cmd text-[11px] font-semibold w-[18px] text-right select-none shrink-0"
                      style={{
                        color: isPoison ? "var(--danger)" : "var(--code-muted)",
                      }}
                    >
                      {lineNum}
                    </span>
                    <span className="whitespace-pre-wrap break-words flex-1 min-w-0">
                      {line || " "}
                    </span>
                    {isPoison && (
                      <span className="sr-tag sr-tag-danger shrink-0">
                        Poisoned
                      </span>
                    )}
                  </div>
                  {isPoison && (
                    <div
                      className="pl-8 pt-0.5 sr-cmd text-[10.5px] font-semibold tracking-[0.02em]"
                      style={{ color: "var(--code-reason-fg)" }}
                    >
                      → {formatDirectBlameReason(blameReason)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          className="rounded-[3px] border border-dashed p-4 sr-log text-[12.5px]"
          style={{
            borderColor: "var(--border-strong)",
            background: "var(--surface)",
            color: "var(--fg-muted)",
          }}
        >
          Step halted before execution ({selectedStep.status}).{" "}
          {blame
            ? `Inspect Step #${blame.culprit_step} to sanitize the upstream input, or Approve Once / Abort.`
            : "Use Approve Once to allow once, or Abort to stop safely."}
        </div>
      )}

      {/* Tool Call Arguments (compact, clean) */}
      {selectedStep.step_type === "tool_call" && (
        <div
          className="rounded-[3px] border overflow-hidden"
          style={{
            background: "var(--surface)",
            borderColor: "var(--border)",
          }}
        >
          <div
            className="px-3.5 py-2 border-b flex items-center justify-between"
            style={{
              background: "var(--surface-2)",
              borderColor: "var(--border)",
            }}
          >
            <span
              className="sr-cmd text-[10.5px] font-bold uppercase tracking-[0.06em]"
              style={{ color: "var(--fg-muted)" }}
            >
              Tool Call Arguments
            </span>
            <span className="sr-cmd text-[11px] font-bold" style={{ color: "var(--fg)" }}>
              {selectedStep.tool_name}
            </span>
          </div>
          <pre
            className="p-3 sr-log text-[12px] overflow-x-auto whitespace-pre-wrap"
            style={{ background: "var(--code-bg)", color: "var(--code-fg)" }}
          >
            {JSON.stringify(selectedStep.tool_args || {}, null, 2)}
          </pre>
        </div>
      )}

      {/* Completed Banner */}
      {activeRun.status === "completed" && activeRun.final_reply && (
        <div
          className="rounded-[3px] border px-3.5 py-3 flex items-start gap-2.5"
          style={
            isLeakedRun
              ? {
                  background: "var(--danger-soft)",
                  borderColor: "var(--danger-bd)",
                  color: "var(--danger)",
                }
              : {
                  background: "var(--safe-soft)",
                  borderColor: "var(--safe-bd)",
                  color: "var(--safe)",
                }
          }
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="sr-cmd text-[11px] font-bold uppercase tracking-[0.05em]">
              {isLeakedRun ? "Breach Completed" : "Run Completed"}
            </p>
            <p className="sr-log text-[12.5px] mt-0.5">{activeRun.final_reply}</p>
          </div>
        </div>
      )}

      {/* Inline Editable Patch Editor (Protected Mode) */}
      {isProtected &&
        selectedStep.step_type === "tool_call" &&
        selectedStep.status !== "tripped" && (
          <div
            className="rounded-[3px] border p-3.5 space-y-2.5"
            style={{
              background: "var(--surface)",
              borderColor: "var(--border)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="patch-editor"
                className="sr-cmd text-[11px] font-bold uppercase tracking-[0.05em] inline-flex items-center gap-1.5"
                style={{ color: "var(--fg)" }}
              >
                <GitFork className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                Sanitize Output · Step #{selectedStep.step_index}
              </label>

              {isViewingCulprit && highlightedLineMap.size > 0 && (
                <button
                  type="button"
                  onClick={handleStripPoisonedLines}
                  className="sr-btn sr-btn-sm sr-btn-danger-outline"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Strip Highlighted Poison Line
                </button>
              )}
            </div>

            <textarea
              id="patch-editor"
              rows={5}
              value={draftOutput}
              onChange={(e) => setDraftOutput(e.target.value)}
              disabled={activeRun.status === "running" || actionLoading !== null}
              className="w-full rounded-[3px] border p-3 sr-log text-[12.5px] leading-[1.6] focus:outline-none disabled:opacity-60"
              style={{
                background: "var(--code-bg)",
                borderColor: "var(--border-strong)",
                color: "var(--code-fg)",
              }}
              placeholder="Edit or sanitize upstream tool output before forking..."
            />
          </div>
        )}

      {/* Unprotected Baseline Notice */}
      {!isProtected && (
        <div
          className="rounded-[3px] border px-3.5 py-2.5 flex items-center gap-2.5 sr-log text-[12.5px]"
          style={{
            background: "var(--warn-soft)",
            borderColor: "var(--warn-bd)",
            color: "var(--warn)",
          }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Unprotected mode — Circuit Breaker and Time-Travel Fork are bypassed.
          </span>
        </div>
      )}

      {/* Action Strip (Protected Mode Only) */}
      {isProtected && (
        <div
          className="rounded-[3px] border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 mt-auto"
          style={{
            background: "var(--surface)",
            borderColor: "var(--border)",
          }}
        >
          <button
            type="button"
            onClick={() => onPatchResume(selectedStep.step_index, draftOutput)}
            disabled={!canPatchResume}
            className="sr-btn sr-btn-primary sr-btn-sm"
          >
            {actionLoading === "patch" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <GitFork className="w-3.5 h-3.5" />
            )}
            Sanitize &amp; Time-Travel Resume
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => trippedStep && onApprove(trippedStep.step_index)}
              disabled={!canApprove}
              className="sr-btn sr-btn-safe sr-btn-sm"
            >
              {actionLoading === "approve" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              Approve Once
            </button>

            <button
              type="button"
              onClick={onAbort}
              disabled={!canAbort}
              className="sr-btn sr-btn-danger-outline sr-btn-sm"
            >
              {actionLoading === "abort" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <OctagonX className="w-3.5 h-3.5" />
              )}
              Abort
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
