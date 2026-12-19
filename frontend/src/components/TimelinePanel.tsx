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
    classes: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  tripped: {
    label: "TRIPPED",
    classes: "bg-rose-50 text-rose-700 border-rose-300",
  },
  completed: {
    label: "COMPLETED",
    classes: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  aborted: {
    label: "ABORTED",
    classes: "bg-slate-100 text-slate-600 border-slate-300",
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
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
      <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-indigo-600" />
            Execution Timeline
          </h2>
          <p className="text-xs text-slate-500">
            Live steps &amp; forked time-travel branches
          </p>
        </div>
        {rootRun && (
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
              RUN_STATUS_STYLE[rootRun.status].classes
            }`}
          >
            {RUN_STATUS_STYLE[rootRun.status].label}
          </span>
        )}
      </div>

      {/* Recent Runs Quick Switcher (e.g. comparing Unprotected vs Protected) */}
      {recentRuns.length > 1 && (
        <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/40 flex items-center gap-1.5 overflow-x-auto">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider shrink-0 mr-1">
            Runs:
          </span>
          {recentRuns.map((r) => {
            const isCurrentTree = rootRun?.run_id === r.run_id;
            return (
              <button
                key={r.run_id}
                type="button"
                onClick={() => onSwitchRootRun(r.run_id)}
                className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                  isCurrentTree
                    ? "bg-indigo-50 text-indigo-700 border-indigo-300"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    r.mode === "unprotected" ? "bg-rose-500" : "bg-emerald-500"
                  }`}
                />
                <span className="font-mono">{r.run_id.slice(0, 12)}</span>
                <span className="text-[10px] opacity-75">({r.mode})</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="p-4 flex-1 overflow-y-auto space-y-4">
        {!rootRun ? (
          <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-4">
            <div className="h-12 w-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
              <Terminal className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-700">
              No active execution yet
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-[240px]">
              Choose a SupportOps scenario above, toggle Unprotected or Protected, and click{" "}
              <span className="font-semibold text-indigo-600">Run Agent</span>.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Root Run Header Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-bold text-slate-800 truncate">
                    {rootRun.run_id}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                      rootRun.mode === "protected"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-rose-100 text-rose-800"
                    }`}
                  >
                    {rootRun.mode}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Primary Timeline · {rootRun.steps.length} step
                  {rootRun.steps.length === 1 ? "" : "s"}
                </p>
              </div>
              {rootRun.forks.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                  <GitBranch className="w-3 h-3" />
                  {rootRun.forks.length} Fork{rootRun.forks.length > 1 ? "s" : ""}
                </span>
              )}
            </div>

            {/* Primary Steps */}
            <div className="space-y-2.5">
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
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2.5 flex items-center gap-2 text-xs font-medium text-indigo-800">
                  <Loader2 className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />
                  <span>
                    {rootRun.steps.length === 0
                      ? "Agent initialized — streaming first step..."
                      : "Executing next reasoning/tool step..."}
                  </span>
                </div>
              )}

              {rootRun.status === "aborted" && (
                <div className="rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 flex items-center gap-2 text-xs font-medium text-slate-700">
                  <XCircle className="w-4 h-4 text-slate-500 shrink-0" />
                  Run aborted by human operator.
                </div>
              )}
            </div>

            {/* Nested Forked Branches (Time-Travel Children via parent_run_id) */}
            {forkRuns.length > 0 && (
              <div className="pt-2 space-y-3">
                {forkRuns.map((fork) => (
                  <div
                    key={fork.run_id}
                    className="ml-3 pl-3.5 border-l-2 border-emerald-400 space-y-2.5"
                  >
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-emerald-900">
                          <GitBranch className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="text-xs font-bold truncate font-mono">
                            {fork.run_id}
                          </span>
                        </div>
                        <p className="text-[11px] text-emerald-700 mt-0.5">
                          Forked from <span className="font-mono">{fork.parent_run_id}</span>{" "}
                          @ Step {fork.forked_from_step}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                          RUN_STATUS_STYLE[fork.status].classes
                        }`}
                      >
                        {RUN_STATUS_STYLE[fork.status].label}
                      </span>
                    </div>

                    <div className="space-y-2">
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

  let cardBorder = "border-slate-200 hover:border-slate-300 bg-white";
  if (isTripped) {
    cardBorder = "border-rose-300 bg-rose-50/70 hover:border-rose-400";
  } else if (isCulprit) {
    cardBorder = "border-amber-300 bg-amber-50/50 hover:border-amber-400";
  } else if (isPatched) {
    cardBorder = "border-sky-300 bg-sky-50/50 hover:border-sky-400";
  }

  if (isSelected) {
    cardBorder += " ring-2 ring-indigo-500 border-indigo-400";
  }

  const badgeConfig = (() => {
    switch (step.status) {
      case "tripped":
        return {
          label: "TRIPPED",
          cls: "bg-rose-600 text-white",
          icon: <AlertOctagon className="w-3 h-3" />,
        };
      case "patched":
        return {
          label: "PATCHED",
          cls: "bg-sky-600 text-white",
          icon: <Sparkles className="w-3 h-3" />,
        };
      case "approved":
        return {
          label: "APPROVED",
          cls: "bg-teal-600 text-white",
          icon: <CheckCircle2 className="w-3 h-3" />,
        };
      case "replayed":
        return {
          label: "REPLAYED",
          cls: "bg-slate-200 text-slate-700",
          icon: <History className="w-3 h-3" />,
        };
      default:
        return {
          label: "OK",
          cls: "bg-emerald-100 text-emerald-800 border border-emerald-200",
          icon: <CheckCircle2 className="w-3 h-3 text-emerald-600" />,
        };
    }
  })();

  const taintBadge = (() => {
    if (step.taint_level === "UNTRUSTED") {
      return "bg-amber-100 text-amber-800 border-amber-200";
    }
    if (step.taint_level === "SANITIZED") {
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    }
    return "bg-slate-100 text-slate-600 border-slate-200";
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
      className={`w-full text-left rounded-xl border p-3 transition-all shadow-sm ${cardBorder}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center h-6 w-6 rounded-lg bg-slate-900 text-white text-xs font-bold shrink-0">
            {step.step_index}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {step.step_type === "tool_call" ? (
                <Terminal className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              ) : (
                <MessageSquareText className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              )}
              <span className="font-mono text-xs font-bold text-slate-900 truncate">
                {title}
              </span>
            </div>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${badgeConfig.cls}`}
        >
          {badgeConfig.icon}
          {badgeConfig.label}
        </span>
      </div>

      <p
        className={`mt-2 text-xs line-clamp-2 ${
          isTripped ? "text-rose-800 font-medium" : "text-slate-600"
        }`}
      >
        {previewText}
      </p>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {step.step_type === "tool_call" && (
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${taintBadge}`}
          >
            {step.taint_level}
          </span>
        )}
        {isCulprit && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
            <ShieldAlert className="w-3 h-3" />
            BLAME SOURCE
          </span>
        )}
        {isApproved && (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-teal-50 text-teal-700 border border-teal-200">
            Human Override
          </span>
        )}
      </div>
    </button>
  );
};
