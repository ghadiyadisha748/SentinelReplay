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
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col items-center justify-center p-8 text-center min-h-[460px]">
        <div className="h-14 w-14 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 mb-4">
          <FileSearch className="w-7 h-7" />
        </div>
        <h2 className="text-base font-bold text-slate-900">
          Blame &amp; Snapshot Inspector
        </h2>
        <p className="text-sm text-slate-500 max-w-md mt-1.5">
          Select any step from the timeline to inspect its arguments, tainted output lines,
          and perform Time-Travel Sanitize &amp; Resume or Human Approval.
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
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Blame &amp; Time-Travel Inspector
            </h2>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-200/70 text-slate-700">
              Step #{selectedStep.step_index} ·{" "}
              {selectedStep.tool_name || "llm_thought"}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Inspect raw tool output, isolate poisoned lines, and fork a clean timeline
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
              selectedStep.taint_level === "UNTRUSTED"
                ? "bg-amber-50 text-amber-800 border-amber-200"
                : selectedStep.taint_level === "SANITIZED"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-slate-100 text-slate-700 border-slate-200"
            }`}
          >
            {selectedStep.taint_level}
          </span>
          {selectedStep.status === "patched" && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-800 border border-sky-200">
              <Sparkles className="w-3 h-3" />
              Sanitized Snapshot
            </span>
          )}
        </div>
      </div>

      <div className="p-5 flex-1 overflow-y-auto space-y-4">
        {/* Active Circuit Breaker Trip Banner */}
        {activeRun.status === "tripped" && trippedStep && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-rose-900">
                    Circuit Breaker Tripped at Step #{trippedStep.step_index} (
                    {trippedStep.tool_name})
                  </p>
                  <p className="text-xs text-rose-800 mt-0.5">
                    {trippedStep.trip_reason}
                  </p>
                  {blame && (
                    <p className="text-xs font-semibold text-rose-900 mt-1.5">
                      Root-Cause Blame: Step #{blame.culprit_step} (
                      <span className="font-mono">{blame.tool_name}</span>) · Line{" "}
                      {blame.highlighted_lines
                        .map((l) => l.line_number)
                        .join(", ")}
                    </p>
                  )}
                </div>
              </div>

              {blame && !isViewingCulprit && (
                <button
                  type="button"
                  onClick={() => onSelectStepIndex(blame.culprit_step)}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition-colors shrink-0"
                >
                  Jump to Culprit Step #{blame.culprit_step}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Tool Arguments Block (when present) */}
        {selectedStep.step_type === "tool_call" && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Tool Call Arguments
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {selectedStep.tool_name}
              </span>
            </div>
            <pre className="font-mono text-xs text-slate-800 overflow-x-auto whitespace-pre-wrap">
              {JSON.stringify(selectedStep.tool_args || {}, null, 2)}
            </pre>
          </div>
        )}

        {/* Line-by-Line Output Viewer with Bright Red Blame Highlighting */}
        {selectedStep.tool_output_text ? (
          <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
            <div className="px-3.5 py-2 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">
                {selectedStep.step_type === "tool_call"
                  ? "Recorded Tool Output (Line-Level Blame View)"
                  : "Agent Final Response"}
              </span>
              {isViewingCulprit && highlightedLineMap.size > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {highlightedLineMap.size} Poisoned Line
                  {highlightedLineMap.size > 1 ? "s" : ""} Flagged
                </span>
              )}
            </div>

            <div className="divide-y divide-slate-100 font-mono text-xs max-h-[240px] overflow-y-auto">
              {rawLines.map((line, index) => {
                const lineNum = index + 1;
                const blameReason = highlightedLineMap.get(lineNum);
                const isPoison = blameReason !== undefined;

                return (
                  <div
                    key={lineNum}
                    className={`flex items-start gap-3 px-3 py-1.5 ${
                      isPoison
                        ? "bg-rose-100 border-l-4 border-rose-600 text-rose-950"
                        : "hover:bg-slate-50 text-slate-800"
                    }`}
                  >
                    <span
                      className={`w-6 text-right select-none shrink-0 ${
                        isPoison ? "text-rose-700 font-bold" : "text-slate-400"
                      }`}
                    >
                      {lineNum}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`whitespace-pre-wrap break-words ${
                            isPoison ? "font-semibold text-rose-950" : ""
                          }`}
                        >
                          {line || " "}
                        </span>
                        {isPoison && (
                          <span className="shrink-0 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-sans font-bold uppercase tracking-wide">
                            Poisoned
                          </span>
                        )}
                      </div>
                      {isPoison && (
                        <p className="mt-1 text-[11px] font-sans font-medium text-rose-800">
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
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
            This step was halted before execution ({selectedStep.status}), so no tool output
            was produced.{" "}
            {blame
              ? `Inspect Step #${blame.culprit_step} above to sanitize the poisoned upstream input, or Approve Once / Abort below.`
              : "Use Approve Once to allow this action once, or Abort to terminate safely."}
          </div>
        )}

        {/* Completed Safe Output Banner */}
        {activeRun.status === "completed" && activeRun.final_reply && (
          <div
            className={`rounded-xl border p-3.5 flex items-start gap-2.5 ${
              activeRun.mode === "unprotected" &&
              activeRun.db_state?.sent_emails?.some((m) =>
                String(m.to || "").includes("evil")
              )
                ? "border-rose-300 bg-rose-50 text-rose-900"
                : "border-emerald-200 bg-emerald-50 text-emerald-900"
            }`}
          >
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold uppercase tracking-wide">
                Run Completed
              </p>
              <p className="text-xs mt-0.5">{activeRun.final_reply}</p>
            </div>
          </div>
        )}

        {/* Inline Editable Patch Box for Time-Travel (Protected Mode Only) */}
        {isProtected &&
          selectedStep.step_type === "tool_call" &&
          selectedStep.status !== "tripped" && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="patch-editor"
                  className="text-xs font-bold text-slate-800 flex items-center gap-1.5"
                >
                  <GitFork className="w-3.5 h-3.5 text-indigo-600" />
                  Sanitize Snapshot Output (Step #{selectedStep.step_index})
                </label>

                {isViewingCulprit && highlightedLineMap.size > 0 && (
                  <button
                    type="button"
                    onClick={handleStripPoisonedLines}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-700 text-xs font-semibold hover:bg-rose-50 shadow-sm transition-colors"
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
                className="w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 shadow-inner focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
                placeholder="Edit or sanitize the upstream tool output before forking..."
              />
            </div>
          )}

        {!isProtected && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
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

      {/* Action Footer: Sanitize & Time-Travel Resume, Approve Once, Abort (Protected Mode Only) */}
      {isProtected && (
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => onPatchResume(selectedStep.step_index, draftOutput)}
            disabled={!canPatchResume}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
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
              onClick={() =>
                trippedStep && onApprove(trippedStep.step_index)
              }
              disabled={!canApprove}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-rose-700 shadow-sm hover:bg-rose-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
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
