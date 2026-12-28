import React from "react";
import { GitBranch, Loader2, XCircle } from "lucide-react";
import type { RunDetail, RunStatus, StepRecord } from "../types/sentinel";

interface TimelinePanelProps {
  rootRun: RunDetail | null;
  forkRuns: RunDetail[];
  recentRuns: RunDetail[];
  activeRunId: string | null;
  selectedStepIndex: number | null;
  onSelectStep: (runId: string, stepIndex: number) => void;
  onSwitchRootRun: (runId: string) => void;
}

const RUN_STATUS_TAG: Record<RunStatus, { label: string; cls: string }> = {
  running: { label: "Running", cls: "sr-tag-warn" },
  tripped: { label: "Tripped", cls: "sr-tag-danger" },
  completed: { label: "Completed", cls: "sr-tag-safe" },
  aborted: { label: "Aborted", cls: "" },
};

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  rootRun,
  forkRuns,
  recentRuns,
  activeRunId,
  selectedStepIndex,
  onSelectStep,
  onSwitchRootRun,
}) => {
  return (
    <section
      className="border-b px-4 sm:px-5 py-3.5"
      style={{
        background: "var(--surface-2)",
        borderColor: "var(--border)",
      }}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h2
            className="sr-cmd text-[11px] font-bold uppercase tracking-[0.08em]"
            style={{ color: "var(--fg-muted)" }}
          >
            Execution Path
          </h2>

          {rootRun && (
            <span className="sr-cmd text-[10px] font-semibold px-1.5 py-0.5 rounded-[3px] border" style={{ background: "var(--bg-alt)", borderColor: "var(--border)", color: "var(--fg-muted)" }}>
              {rootRun.run_id}
            </span>
          )}

          {recentRuns.length > 1 && (
            <div className="flex items-center gap-1 overflow-x-auto">
              {recentRuns.map((r) => {
                const isCurrent = rootRun?.run_id === r.run_id;
                return (
                  <button
                    key={r.run_id}
                    type="button"
                    onClick={() => onSwitchRootRun(r.run_id)}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[3px] border sr-cmd text-[10px] font-bold transition-colors shrink-0"
                    style={{
                      background: isCurrent ? "var(--surface)" : "transparent",
                      borderColor: isCurrent ? "var(--accent)" : "var(--border)",
                      color: isCurrent ? "var(--fg)" : "var(--fg-muted)",
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        background:
                          r.mode === "unprotected"
                            ? "var(--danger)"
                            : "var(--safe)",
                      }}
                    />
                    {r.run_id.slice(0, 10)}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {rootRun ? (
          <span className={`sr-tag ${RUN_STATUS_TAG[rootRun.status].cls}`}>
            {RUN_STATUS_TAG[rootRun.status].label}
          </span>
        ) : (
          <span className="sr-tag">Idle</span>
        )}
      </div>

      {/* Horizontal Step Strip — Montserrat + Inter Hybrid (no ">_" prefix, no grey desc!) */}
      {!rootRun ? (
        <div
          className="rounded-[3px] border border-dashed px-4 py-3 sr-log text-[12.5px]"
          style={{
            borderColor: "var(--border-strong)",
            background: "var(--surface)",
            color: "var(--fg-muted)",
          }}
        >
          Choose a scenario, select Unprotected or Protected, and click Run Agent.
        </div>
      ) : (
        <div className="space-y-3">
          {/* Primary Timeline */}
          <div className="flex flex-col md:flex-row md:items-center gap-0 md:flex-wrap">
            {rootRun.steps.map((step, idx) => {
              const isSelected =
                activeRunId === rootRun.run_id &&
                selectedStepIndex === step.step_index;
              const isCulprit =
                rootRun.blame?.culprit_step === step.step_index;
              return (
                <React.Fragment key={`${rootRun.run_id}-${step.step_index}`}>
                  <PathCard
                    step={step}
                    isSelected={isSelected}
                    isCulprit={isCulprit}
                    onClick={() => onSelectStep(rootRun.run_id, step.step_index)}
                  />
                  {idx < rootRun.steps.length - 1 && (
                    <div
                      aria-hidden="true"
                      className="w-[1px] h-3.5 md:w-7 md:h-[1px] ml-4 md:ml-0 md:mx-1.5 shrink-0"
                      style={{ background: "var(--border-strong)" }}
                    />
                  )}
                </React.Fragment>
              );
            })}

            {rootRun.status === "running" && (
              <div
                className="inline-flex items-center gap-2 px-3 py-2 rounded-[3px] border sr-cmd text-[11px] font-bold md:ml-2 mt-2 md:mt-0"
                style={{
                  borderColor: "var(--warn-bd)",
                  background: "var(--warn-soft)",
                  color: "var(--warn)",
                }}
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>{rootRun.steps.length === 0 ? "Starting" : "Running"}</span>
              </div>
            )}

            {rootRun.status === "aborted" && (
              <div
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[3px] border sr-cmd text-[11px] font-bold md:ml-2 mt-2 md:mt-0"
                style={{
                  borderColor: "var(--border-strong)",
                  background: "var(--surface)",
                  color: "var(--fg-muted)",
                }}
              >
                <XCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Aborted</span>
              </div>
            )}
          </div>

          {/* Forked Timelines */}
          {forkRuns.length > 0 && (
            <div className="space-y-2.5 pt-1">
              {forkRuns.map((fork) => (
                <div
                  key={fork.run_id}
                  className="pl-3.5 border-l-2 space-y-2"
                  style={{ borderColor: "var(--safe)" }}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 sr-cmd text-[10.5px] font-bold uppercase tracking-[0.05em]"
                      style={{ color: "var(--safe)" }}
                    >
                      <GitBranch className="w-3.5 h-3.5" />
                      Fork {fork.run_id} · Step {fork.forked_from_step}
                    </span>
                    <span className={`sr-tag ${RUN_STATUS_TAG[fork.status].cls}`}>
                      {RUN_STATUS_TAG[fork.status].label}
                    </span>
                  </div>

                  <div className="flex flex-col md:flex-row md:items-center gap-0 md:flex-wrap">
                    {fork.steps.map((step, idx) => {
                      const isSelected =
                        activeRunId === fork.run_id &&
                        selectedStepIndex === step.step_index;
                      const isCulprit =
                        fork.blame?.culprit_step === step.step_index;
                      return (
                        <React.Fragment key={`${fork.run_id}-${step.step_index}`}>
                          <PathCard
                            step={step}
                            isSelected={isSelected}
                            isCulprit={isCulprit}
                            onClick={() =>
                              onSelectStep(fork.run_id, step.step_index)
                            }
                          />
                          {idx < fork.steps.length - 1 && (
                            <div
                              aria-hidden="true"
                              className="w-[1px] h-3.5 md:w-7 md:h-[1px] ml-4 md:ml-0 md:mx-1.5 shrink-0"
                              style={{ background: "var(--safe-bd)" }}
                            />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

interface PathCardProps {
  step: StepRecord;
  isSelected: boolean;
  isCulprit: boolean;
  onClick: () => void;
}

const PathCard: React.FC<PathCardProps> = ({
  step,
  isSelected,
  isCulprit,
  onClick,
}) => {
  const isTripped = step.status === "tripped";
  const isPatched = step.status === "patched";
  const isApproved = step.status === "approved";

  const title =
    step.step_type === "tool_call"
      ? step.tool_name || "tool_call"
      : "Assistant Final Reply";

  const statusTag = (() => {
    switch (step.status) {
      case "tripped":
        return { label: "Tripped", cls: "sr-tag-danger" };
      case "patched":
        return { label: "Patched", cls: "sr-tag-safe" };
      case "approved":
        return { label: "Approved", cls: "sr-tag-safe" };
      case "replayed":
        return { label: "Replayed", cls: "" };
      default:
        return { label: "OK", cls: "sr-tag-safe" };
    }
  })();

  const taintTagCls =
    step.taint_level === "UNTRUSTED"
      ? "sr-tag-warn"
      : step.taint_level === "SANITIZED"
      ? "sr-tag-safe"
      : "";

  const borderColor = isTripped
    ? "var(--danger-bd)"
    : isSelected
    ? "var(--accent)"
    : isPatched
    ? "var(--safe-bd)"
    : isCulprit
    ? "var(--warn-bd)"
    : "var(--border)";

  const accentStripe = isTripped
    ? "var(--danger)"
    : isSelected
    ? "var(--accent)"
    : isPatched
    ? "var(--safe)"
    : isCulprit
    ? "var(--warn)"
    : undefined;

  return (
    <button
      type="button"
      onClick={onClick}
      className="text-left rounded-[3px] border px-3.5 py-2.5 flex flex-col gap-2 min-w-[205px] md:max-w-[310px] md:flex-1 transition-colors"
      style={{
        background: isTripped ? "var(--danger-soft)" : "var(--surface)",
        borderColor,
        boxShadow: accentStripe ? `inset 3px 0 0 ${accentStripe}` : "none",
      }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span
          className="sr-cmd text-[10.5px] font-bold tracking-[0.04em] px-1.5 py-[2px] rounded-[3px] border shrink-0"
          style={{
            background: "var(--bg-alt)",
            borderColor: "var(--border)",
            color: "var(--fg-muted)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {String(step.step_index).padStart(2, "0")}
        </span>
        <span
          className="sr-cmd text-[13px] font-bold tracking-[-0.015em] truncate"
          style={{ color: "var(--fg)" }}
        >
          {title}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {step.step_type === "tool_call" ? (
          <span className={`sr-tag ${taintTagCls}`}>{step.taint_level}</span>
        ) : (
          <span className={`sr-tag ${statusTag.cls}`}>{statusTag.label}</span>
        )}
        {step.step_type === "tool_call" && isTripped && (
          <span className="sr-tag sr-tag-danger">Tripped</span>
        )}
        {isCulprit && <span className="sr-tag sr-tag-danger">Blame Source</span>}
        {isPatched && <span className="sr-tag sr-tag-safe">Sanitized</span>}
        {isApproved && <span className="sr-tag sr-tag-safe">Approved</span>}
      </div>
    </button>
  );
};
