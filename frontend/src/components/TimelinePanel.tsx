import React from "react";
import {
  CheckCircle2,
  AlertOctagon,
  GitBranch,
  Terminal,
  MessageSquareText,
  Sparkles,
  History,
  XCircle,
  ShieldAlert,
  Loader2,
} from "lucide-react";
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

const RUN_STATUS_STYLE: Record<RunStatus, { label: string; classes: string }> = {
  running: {
    label: "RUNNING",
    classes: "bg-[#1d222b] text-[#fbbf24] border-[#d97706]/60",
  },
  tripped: {
    label: "TRIPPED",
    classes: "bg-[#450a0a] text-[#fca5a5] border-[#dc2626]",
  },
  completed: {
    label: "COMPLETED",
    classes: "bg-[#052e16] text-[#86efac] border-[#16a34a]/70",
  },
  aborted: {
    label: "ABORTED",
    classes: "bg-[#232833] text-[#9ca3af] border-[#4b5563]",
  },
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
    <section className="bg-[#181c23] text-[#f3f4f6] flex flex-col h-full">
      <div className="px-4 py-3 border-b border-[#262c36] bg-[#14181f] flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#e5e7eb] flex items-center gap-2">
            <History className="w-3.5 h-3.5 text-[#d97706]" />
            Execution Timeline
          </h2>
          <p className="text-[11px] text-[#9ca3af] mt-0.5">
            Live steps &amp; forked time-travel branches
          </p>
        </div>
        {rootRun && (
          <span
            className={`font-mono px-2 py-0.5 rounded text-[10px] font-bold border ${
              RUN_STATUS_STYLE[rootRun.status].classes
            }`}
          >
            {RUN_STATUS_STYLE[rootRun.status].label}
          </span>
        )}
      </div>

      {/* Recent Runs Quick Switcher */}
      {recentRuns.length > 1 && (
        <div className="px-3 py-2 border-b border-[#262c36] bg-[#14181f] flex items-center gap-1.5 overflow-x-auto soc-dark-scroll">
          <span className="text-[10px] font-mono font-semibold text-[#6b7280] uppercase shrink-0 mr-1">
            Runs:
          </span>
          {recentRuns.map((r) => {
            const isCurrentTree = rootRun?.run_id === r.run_id;
            return (
              <button
                key={r.run_id}
                type="button"
                onClick={() => onSwitchRootRun(r.run_id)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-2 py-1 rounded text-[10px] font-mono border transition-colors ${
                  isCurrentTree
                    ? "bg-[#232833] text-[#f9fafb] border-[#d97706]"
                    : "bg-[#181c23] text-[#9ca3af] border-[#323947] hover:text-[#e5e7eb] hover:border-[#4b5563]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    r.mode === "unprotected" ? "bg-[#dc2626]" : "bg-[#16a34a]"
                  }`}
                />
                <span>{r.run_id.slice(0, 12)}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="p-3.5 flex-1 overflow-y-auto space-y-3 soc-dark-scroll">
        {!rootRun ? (
          <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-4">
            <div className="h-10 w-10 rounded-md bg-[#232833] border border-[#323947] flex items-center justify-center text-[#9ca3af] mb-3">
              <Terminal className="w-5 h-5" />
            </div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#e5e7eb]">
              No active execution
            </p>
            <p className="text-xs text-[#9ca3af] mt-1 max-w-[220px]">
              Choose a scenario above, toggle Unprotected or Protected, and click{" "}
              <span className="font-semibold text-[#fbbf24]">Run Agent</span>.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Root Run Header */}
            <div className="rounded-md border border-[#323947] bg-[#1d222b] px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-bold text-[#f9fafb] truncate">
                    {rootRun.run_id}
                  </span>
                  <span
                    className={`font-mono px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                      rootRun.mode === "protected"
                        ? "bg-[#052e16] text-[#86efac] border border-[#16a34a]/50"
                        : "bg-[#450a0a] text-[#fca5a5] border border-[#dc2626]/60"
                    }`}
                  >
                    {rootRun.mode}
                  </span>
                </div>
                <p className="font-mono text-[10px] text-[#9ca3af] mt-0.5">
                  Primary Timeline · {rootRun.steps.length} step
                  {rootRun.steps.length === 1 ? "" : "s"}
                </p>
              </div>
              {rootRun.forks.length > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[#181c23] text-[#86efac] border border-[#16a34a]/60 shrink-0">
                  <GitBranch className="w-3 h-3" />
                  {rootRun.forks.length} Fork{rootRun.forks.length > 1 ? "s" : ""}
                </span>
              )}
            </div>

            {/* Primary Steps */}
            <div className="space-y-2">
              {rootRun.steps.map((step) => {
                const isSelected =
                  activeRunId === rootRun.run_id &&
                  selectedStepIndex === step.step_index;
                const isCulprit =
                  rootRun.blame?.culprit_step === step.step_index;
                return (
                  <StepCard
                    key={`${rootRun.run_id}-${step.step_index}`}
                    step={step}
                    isSelected={isSelected}
                    isCulprit={isCulprit}
                    onClick={() => onSelectStep(rootRun.run_id, step.step_index)}
                  />
                );
              })}

              {rootRun.status === "running" && (
                <div className="rounded-md border border-[#d97706]/60 bg-[#422006]/40 px-3 py-2 flex items-center gap-2 text-xs font-mono text-[#fde68a]">
                  <Loader2 className="w-3.5 h-3.5 text-[#f59e0b] animate-spin shrink-0" />
                  <span>
                    {rootRun.steps.length === 0
                      ? "Initializing agent trace..."
                      : "Executing next step..."}
                  </span>
                </div>
              )}

              {rootRun.status === "aborted" && (
                <div className="rounded-md border border-[#4b5563] bg-[#232833] px-3 py-2 flex items-center gap-2 text-xs font-mono text-[#d1d5db]">
                  <XCircle className="w-3.5 h-3.5 text-[#9ca3af] shrink-0" />
                  Run aborted by operator.
                </div>
              )}
            </div>

            {/* Nested Forked Branches */}
            {forkRuns.length > 0 && (
              <div className="pt-1 space-y-2.5">
                {forkRuns.map((fork) => (
                  <div
                    key={fork.run_id}
                    className="ml-2.5 pl-3 border-l-2 border-[#16a34a] space-y-2"
                  >
                    <div className="rounded-md border border-[#16a34a]/50 bg-[#052e16]/50 px-2.5 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[#86efac]">
                          <GitBranch className="w-3.5 h-3.5 shrink-0" />
                          <span className="text-[11px] font-bold truncate font-mono">
                            {fork.run_id}
                          </span>
                        </div>
                        <p className="text-[10px] font-mono text-[#bbf7d0]/80 mt-0.5">
                          Forked @ Step {fork.forked_from_step}
                        </p>
                      </div>
                      <span
                        className={`font-mono px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${
                          RUN_STATUS_STYLE[fork.status].classes
                        }`}
                      >
                        {RUN_STATUS_STYLE[fork.status].label}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {fork.steps.map((step) => {
                        const isSelected =
                          activeRunId === fork.run_id &&
                          selectedStepIndex === step.step_index;
                        const isCulprit =
                          fork.blame?.culprit_step === step.step_index;
                        return (
                          <StepCard
                            key={`${fork.run_id}-${step.step_index}`}
                            step={step}
                            isSelected={isSelected}
                            isCulprit={isCulprit}
                            onClick={() =>
                              onSelectStep(fork.run_id, step.step_index)
                            }
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

interface StepCardProps {
  step: StepRecord;
  isSelected: boolean;
  isCulprit: boolean;
  onClick: () => void;
}

const StepCard: React.FC<StepCardProps> = ({
  step,
  isSelected,
  isCulprit,
  onClick,
}) => {
  const isTripped = step.status === "tripped";
  const isPatched = step.status === "patched";
  const isApproved = step.status === "approved";

  let cardBorder = "border-[#323947] hover:border-[#4b5563] bg-[#232833]";
  if (isTripped) {
    cardBorder = "border-[#dc2626] bg-[#450a0a]/60 hover:border-[#ef4444]";
  } else if (isCulprit) {
    cardBorder = "border-[#ca8a04] bg-[#422006]/45 hover:border-[#eab308]";
  } else if (isPatched) {
    cardBorder = "border-[#16a34a] bg-[#052e16]/45 hover:border-[#22c55e]";
  }

  if (isSelected) {
    cardBorder += " ring-1 ring-[#d97706] border-[#d97706]";
  }

  const badgeConfig = (() => {
    switch (step.status) {
      case "tripped":
        return {
          label: "TRIPPED",
          cls: "bg-[#dc2626] text-white",
          icon: <AlertOctagon className="w-3 h-3" />,
        };
      case "patched":
        return {
          label: "PATCHED",
          cls: "bg-[#16a34a] text-white",
          icon: <Sparkles className="w-3 h-3" />,
        };
      case "approved":
        return {
          label: "APPROVED",
          cls: "bg-[#0d9488] text-white",
          icon: <CheckCircle2 className="w-3 h-3" />,
        };
      case "replayed":
        return {
          label: "REPLAYED",
          cls: "bg-[#323947] text-[#e5e7eb]",
          icon: <History className="w-3 h-3" />,
        };
      default:
        return {
          label: "OK",
          cls: "bg-[#052e16] text-[#86efac] border border-[#16a34a]/50",
          icon: <CheckCircle2 className="w-3 h-3" />,
        };
    }
  })();

  const taintBadge = (() => {
    if (step.taint_level === "UNTRUSTED") {
      return "bg-[#422006] text-[#fde047] border-[#ca8a04]/70";
    }
    if (step.taint_level === "SANITIZED") {
      return "bg-[#052e16] text-[#86efac] border-[#16a34a]/60";
    }
    return "bg-[#181c23] text-[#9ca3af] border-[#323947]";
  })();

  const title =
    step.step_type === "tool_call"
      ? step.tool_name || "tool_call"
      : "Assistant Final Reply";

  const previewText = isTripped
    ? step.trip_reason || "Blocked by Circuit Breaker"
    : step.tool_output_text || JSON.stringify(step.tool_args || {});

  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left rounded-md border p-2.5 transition-colors ${cardBorder}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono inline-flex items-center justify-center h-5 w-5 rounded bg-[#12151a] border border-[#323947] text-[#f3f4f6] text-[10px] font-bold shrink-0">
            {String(step.step_index).padStart(2, "0")}
          </span>
          <div className="flex items-center gap-1.5 min-w-0">
            {step.step_type === "tool_call" ? (
              <Terminal className="w-3 h-3 text-[#9ca3af] shrink-0" />
            ) : (
              <MessageSquareText className="w-3 h-3 text-[#fbbf24] shrink-0" />
            )}
            <span className="font-mono text-xs font-bold text-[#f9fafb] truncate">
              {title}
            </span>
          </div>
        </div>

        <span
          className={`font-mono inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${badgeConfig.cls}`}
        >
          {badgeConfig.icon}
          {badgeConfig.label}
        </span>
      </div>

      <p
        className={`mt-1.5 text-[11px] line-clamp-2 leading-snug ${
          isTripped ? "text-[#fecaca] font-medium" : "text-[#9ca3af]"
        }`}
      >
        {previewText}
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {step.step_type === "tool_call" && (
          <span
            className={`font-mono px-1.5 py-0.5 rounded text-[10px] font-semibold border ${taintBadge}`}
          >
            {step.taint_level}
          </span>
        )}
        {isCulprit && (
          <span className="font-mono inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#dc2626]/25 text-[#fca5a5] border border-[#dc2626]">
            <ShieldAlert className="w-3 h-3" />
            BLAME SOURCE
          </span>
        )}
        {isApproved && (
          <span className="font-mono px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#134e4a] text-[#99f6e4] border border-[#14b8a6]/60">
            Human Override
          </span>
        )}
      </div>
    </button>
  );
};
