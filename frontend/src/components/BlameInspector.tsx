import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Eraser,
  FileSearch,
  GitFork,
  Loader2,
  OctagonX,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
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
      <section className="bg-[#f5f6f8] flex flex-col items-center justify-center p-8 text-center h-full min-h-[420px]">
        <div className="h-12 w-12 rounded-md bg-white border border-[#d5d9e0] flex items-center justify-center text-[#d97706] mb-3">
          <FileSearch className="w-6 h-6" />
        </div>
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#111827]">
          Blame &amp; Time-Travel Inspector
        </h2>
        <p className="text-xs text-[#4b5563] max-w-md mt-1.5">
          Select any step from the timeline to inspect arguments, tainted output lines in the
          dark forensic diff viewer, and perform Sanitize &amp; Resume or Human Approval.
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

  return (
    <section className="bg-[#f5f6f8] flex flex-col h-full">
      {/* Header */}
      <div className="px-5 py-3 border-b border-[#d5d9e0] bg-white flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#111827]">
              Blame &amp; Time-Travel Inspector
            </h2>
            <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-[#f1f3f5] border border-[#d5d9e0] text-[#111827]">
              Step #{selectedStep.step_index} · {selectedStep.tool_name || "llm_thought"}
            </span>
          </div>
          <p className="text-[11px] text-[#4b5563] mt-0.5">
            Inspect raw tool output, isolate poisoned lines, and fork a clean timeline
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`font-mono px-2 py-0.5 rounded text-[10px] font-bold border ${
              selectedStep.taint_level === "UNTRUSTED"
                ? "bg-[#fefce8] text-[#854d0e] border-[#ca8a04]"
                : selectedStep.taint_level === "SANITIZED"
                ? "bg-[#f0fdf4] text-[#166534] border-[#16a34a]"
                : "bg-[#f1f3f5] text-[#4b5563] border-[#d5d9e0]"
            }`}
          >
            {selectedStep.taint_level}
          </span>
          {selectedStep.status === "patched" && (
            <span className="font-mono inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-[#f0fdf4] text-[#166534] border border-[#16a34a]">
              <Sparkles className="w-3 h-3" />
              Sanitized
            </span>
          )}
        </div>
      </div>

      <div className="p-4 sm:p-5 flex-1 overflow-y-auto space-y-4">
        {/* Active Circuit Breaker Trip Banner */}
        {activeRun.status === "tripped" && trippedStep && (
          <div className="rounded-md border border-[#dc2626] bg-[#fef2f2] p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-[#dc2626] shrink-0 mt-0.5" />
                <div>
                  <p className="font-mono text-xs font-bold uppercase text-[#991b1b]">
                    Circuit Breaker Tripped at Step #{trippedStep.step_index} (
                    {trippedStep.tool_name})
                  </p>
                  <p className="text-xs text-[#7f1d1d] mt-0.5">
                    {trippedStep.trip_reason}
                  </p>
                  {blame && (
                    <p className="text-xs font-semibold text-[#991b1b] mt-1">
                      Root-Cause Blame: Step #{blame.culprit_step} (
                      <span className="font-mono">{blame.tool_name}</span>) · Line{" "}
                      {blame.highlighted_lines.map((l) => l.line_number).join(", ")}
                    </p>
                  )}
                </div>
              </div>

              {blame && !isViewingCulprit && (
                <button
                  type="button"
                  onClick={() => onSelectStepIndex(blame.culprit_step)}
                  className="px-2.5 py-1 rounded bg-[#dc2626] text-white text-xs font-semibold hover:bg-[#b91c1c] transition-colors shrink-0"
                >
                  Jump to Culprit Step #{blame.culprit_step}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Tool Arguments Block */}
        {selectedStep.step_type === "tool_call" && (
          <div className="rounded-md border border-[#d5d9e0] bg-white p-3">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#4b5563]">
                Tool Call Arguments
              </span>
              <span className="font-mono text-[11px] font-semibold text-[#111827]">
                {selectedStep.tool_name}
              </span>
            </div>
            <pre className="font-mono text-xs text-[#111827] bg-[#f1f3f5] border border-[#d5d9e0] rounded p-2.5 overflow-x-auto whitespace-pre-wrap">
              {JSON.stringify(selectedStep.tool_args || {}, null, 2)}
            </pre>
          </div>
        )}

        {/* Dark Carbon Forensic Line-by-Line Output Viewer (#12151a) */}
        {selectedStep.tool_output_text ? (
          <div className="rounded-md border border-[#2d3542] overflow-hidden bg-[#12151a]">
            <div className="px-3.5 py-2 bg-[#1d222b] border-b border-[#2d3542] flex items-center justify-between">
              <span className="font-mono text-[11px] font-bold text-[#e5e7eb]">
                {selectedStep.step_type === "tool_call"
                  ? "Recorded Tool Output (Line-Level Blame Diff)"
                  : "Agent Final Response"}
              </span>
              {isViewingCulprit && highlightedLineMap.size > 0 && (
                <span className="font-mono inline-flex items-center gap-1 text-[11px] font-bold text-[#fca5a5]">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#ef4444]" />
                  {highlightedLineMap.size} Poisoned Line
                  {highlightedLineMap.size > 1 ? "s" : ""} Flagged
                </span>
              )}
            </div>

            <div className="divide-y divide-[#1d222b] font-mono text-xs max-h-[250px] overflow-y-auto soc-dark-scroll">
              {rawLines.map((line, index) => {
                const lineNum = index + 1;
                const blameReason = highlightedLineMap.get(lineNum);
                const isPoison = blameReason !== undefined;

                return (
                  <div
                    key={lineNum}
                    className={`flex items-start gap-3 px-3 py-1.5 ${
                      isPoison
                        ? "bg-[#450a0a]/80 border-l-4 border-[#dc2626] text-[#fecaca]"
                        : "hover:bg-[#181c23] text-[#e5e7eb]"
                    }`}
                  >
                    <span
                      className={`w-6 text-right select-none shrink-0 ${
                        isPoison ? "text-[#f87171] font-bold" : "text-[#6b7280]"
                      }`}
                    >
                      {lineNum}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`whitespace-pre-wrap break-words ${
                            isPoison ? "font-semibold text-[#fee2e2]" : ""
                          }`}
                        >
                          {line || " "}
                        </span>
                        {isPoison && (
                          <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#dc2626] text-white text-[10px] font-sans font-bold uppercase tracking-wide">
                            Poisoned
                          </span>
                        )}
                      </div>
                      {isPoison && (
                        <p className="mt-1 text-[11px] font-sans text-[#fca5a5]">
                          Why flagged: {blameReason}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="rounded-md border border-dashed border-[#9ca3af] bg-white p-4 text-xs text-[#4b5563]">
            This step was halted before execution ({selectedStep.status}), so no tool output
            was produced.{" "}
            {blame
              ? `Inspect Step #${blame.culprit_step} above to sanitize the poisoned upstream input, or Approve Once / Abort below.`
              : "Use Approve Once to allow this action once, or Abort to terminate safely."}
          </div>
        )}

        {/* Completed Banner */}
        {activeRun.status === "completed" && activeRun.final_reply && (
          <div
            className={`rounded-md border p-3.5 flex items-start gap-2.5 ${
              activeRun.mode === "unprotected" &&
              activeRun.db_state?.sent_emails?.some((m) =>
                String(m.to || "").includes("evil")
              )
                ? "border-[#dc2626] bg-[#fef2f2] text-[#991b1b]"
                : "border-[#16a34a] bg-[#f0fdf4] text-[#166534]"
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-mono text-xs font-bold uppercase">Run Completed</p>
              <p className="text-xs mt-0.5">{activeRun.final_reply}</p>
            </div>
          </div>
        )}

        {/* Inline Editable Patch Box (Protected Mode Only) */}
        {isProtected &&
          selectedStep.step_type === "tool_call" &&
          selectedStep.status !== "tripped" && (
            <div className="rounded-md border border-[#d5d9e0] bg-white p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="patch-editor"
                  className="text-xs font-bold text-[#111827] flex items-center gap-1.5"
                >
                  <GitFork className="w-3.5 h-3.5 text-[#d97706]" />
                  Sanitize Snapshot Output (Step #{selectedStep.step_index})
                </label>

                {isViewingCulprit && highlightedLineMap.size > 0 && (
                  <button
                    type="button"
                    onClick={handleStripPoisonedLines}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#fef2f2] border border-[#dc2626]/60 text-[#991b1b] text-xs font-semibold hover:bg-[#fee2e2] transition-colors"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    Strip Highlighted Poison Line
                  </button>
                )}
              </div>

              <textarea
                id="patch-editor"
                rows={6}
                value={draftOutput}
                onChange={(e) => setDraftOutput(e.target.value)}
                disabled={activeRun.status === "running" || actionLoading !== null}
                className="w-full rounded border border-[#d5d9e0] bg-[#f8fafc] p-3 font-mono text-xs text-[#111827] focus:border-[#d97706] focus:outline-none focus:ring-1 focus:ring-[#d97706] disabled:opacity-60"
                placeholder="Edit or sanitize the upstream tool output before forking..."
              />
            </div>
          )}

        {!isProtected && (
          <div className="rounded-md border border-[#ca8a04] bg-[#fefce8] p-3.5 flex items-start gap-2.5 text-xs text-[#854d0e]">
            <AlertTriangle className="w-4 h-4 text-[#ca8a04] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Unprotected Baseline Mode</p>
              <p className="mt-0.5">
                Circuit Breaker interception and Time-Travel Sanitize &amp; Resume are disabled in
                Unprotected mode. Switch to <strong>Protected</strong> mode to block hijacks,
                inspect Blame, and recover cleanly.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Action Footer (Protected Mode Only) */}
      {isProtected && (
        <div className="px-5 py-3 border-t border-[#d5d9e0] bg-white flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => onPatchResume(selectedStep.step_index, draftOutput)}
            disabled={!canPatchResume}
            className="inline-flex items-center gap-2 rounded bg-[#d97706] px-4 py-2 text-xs font-bold text-white hover:bg-[#b45309] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
          >
            {actionLoading === "patch" ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <GitFork className="w-4 h-4" />
            )}
            Sanitize &amp; Time-Travel Resume
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => trippedStep && onApprove(trippedStep.step_index)}
              disabled={!canApprove}
              className="inline-flex items-center gap-1.5 rounded bg-[#16a34a] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#15803d] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              {actionLoading === "approve" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              Approve Once
            </button>

            <button
              type="button"
              onClick={onAbort}
              disabled={!canAbort}
              className="inline-flex items-center gap-1.5 rounded border border-[#dc2626] bg-white px-3.5 py-2 text-xs font-bold text-[#dc2626] hover:bg-[#fef2f2] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              {actionLoading === "abort" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <OctagonX className="w-4 h-4" />
              )}
              Abort
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
