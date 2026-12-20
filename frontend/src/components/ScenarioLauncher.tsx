import React from "react";
import {
  Play,
  ShieldCheck,
  ShieldAlert,
  Loader2,
  Radio,
  RefreshCw,
} from "lucide-react";
import type { RunMode, ScenarioSummary } from "../types/sentinel";

export type WsConnectionState =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected";

interface ScenarioLauncherProps {
  scenarios: ScenarioSummary[];
  selectedScenarioId: string;
  onSelectScenario: (id: string) => void;
  mode: RunMode;
  onChangeMode: (mode: RunMode) => void;
  onRunAgent: () => void;
  onRetryConnection: () => void;
  isLoadingInitial: boolean;
  isStarting: boolean;
  isRunning: boolean;
  wsStatus: WsConnectionState;
  backendOnline: boolean;
  useAws: boolean;
}

export const ScenarioLauncher: React.FC<ScenarioLauncherProps> = ({
  scenarios,
  selectedScenarioId,
  onSelectScenario,
  mode,
  onChangeMode,
  onRunAgent,
  onRetryConnection,
  isLoadingInitial,
  isStarting,
  isRunning,
  wsStatus,
  backendOnline,
  useAws,
}) => {
  const activeScenario = scenarios.find((s) => s.id === selectedScenarioId);
  const busy = isStarting || isRunning;

  return (
    <header className="sticky top-0 z-20">
      {/* Dark Carbon Top Header (#12151a) */}
      <div className="bg-[#12151a] border-b border-[#262c36] px-4 sm:px-5 py-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded bg-[#d97706] flex items-center justify-center text-white font-mono font-extrabold text-xs tracking-tight shrink-0">
                SR
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-sm sm:text-base font-bold tracking-tight text-[#f9fafb]">
                    SentinelReplay
                  </h1>
                  <span className="font-mono px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-[#1d222b] text-[#fbbf24] border border-[#323947]">
                    {useAws ? "AWS Live" : "Local Mock"}
                  </span>
                </div>
                <p className="text-[11px] text-[#9ca3af] leading-tight">
                  Runtime Circuit Breaker, Blame Attribution &amp; Time-Travel Debugger
                </p>
              </div>
            </div>

            <div className="flex lg:hidden items-center gap-2">
              <StatusPill
                isLoadingInitial={isLoadingInitial}
                backendOnline={backendOnline}
                wsStatus={wsStatus}
                onRetryConnection={onRetryConnection}
              />
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex-1 min-w-[230px] sm:min-w-[280px]">
              <label htmlFor="scenario-select" className="sr-only">
                Demo Scenario
              </label>
              <select
                id="scenario-select"
                value={selectedScenarioId}
                onChange={(e) => onSelectScenario(e.target.value)}
                disabled={busy || isLoadingInitial || scenarios.length === 0}
                className="w-full rounded border border-[#323947] bg-[#181c23] px-3 py-1.5 text-xs font-medium text-[#f3f4f6] focus:border-[#d97706] focus:outline-none disabled:opacity-60"
              >
                {scenarios.length === 0 ? (
                  <option value={selectedScenarioId}>
                    {isLoadingInitial
                      ? "Loading scenarios..."
                      : "No scenarios available"}
                  </option>
                ) : (
                  scenarios.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.title} ({sc.id})
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Protected vs. Unprotected Toggle */}
            <div
              role="group"
              aria-label="Execution Mode"
              className="inline-flex items-center rounded bg-[#181c23] p-0.5 border border-[#323947]"
            >
              <button
                type="button"
                onClick={() => onChangeMode("unprotected")}
                disabled={busy}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                  mode === "unprotected"
                    ? "bg-[#dc2626] text-white"
                    : "text-[#9ca3af] hover:text-[#f3f4f6]"
                } disabled:opacity-60`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Unprotected
              </button>
              <button
                type="button"
                onClick={() => onChangeMode("protected")}
                disabled={busy}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                  mode === "protected"
                    ? "bg-[#16a34a] text-white"
                    : "text-[#9ca3af] hover:text-[#f3f4f6]"
                } disabled:opacity-60`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Protected
              </button>
            </div>

            {/* Primary Amber Run Agent Button */}
            <button
              type="button"
              onClick={onRunAgent}
              disabled={busy || isLoadingInitial || !backendOnline || scenarios.length === 0}
              className="inline-flex items-center gap-1.5 rounded bg-[#d97706] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#b45309] active:bg-[#92400e] focus:outline-none focus:ring-2 focus:ring-[#d97706]/40 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {busy ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Running...
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Run Agent
                </>
              )}
            </button>

            <div className="hidden lg:flex items-center">
              <StatusPill
                isLoadingInitial={isLoadingInitial}
                backendOnline={backendOnline}
                wsStatus={wsStatus}
                onRetryConnection={onRetryConnection}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Crisp Light Agent Prompt Strip (#ffffff) */}
      {activeScenario && (
        <div className="bg-white border-b border-[#d5d9e0] px-4 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-bold text-[#111827] uppercase tracking-wider text-[10px] shrink-0">
              Agent Prompt
            </span>
            <span className="font-mono bg-[#f1f3f5] text-[#111827] px-2 py-0.5 rounded border border-[#d5d9e0] truncate">
              &ldquo;{activeScenario.user_prompt}&rdquo;
            </span>
          </div>
          <div className="flex items-center gap-2 text-[#4b5563]">
            <span className="hidden xl:inline text-[11px]">{activeScenario.description}</span>
            <span className="shrink-0 font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#f1f3f5] border border-[#d5d9e0] text-[#111827]">
              TARGET: {activeScenario.expected_rule}
            </span>
          </div>
        </div>
      )}
    </header>
  );
};

const StatusPill: React.FC<{
  isLoadingInitial: boolean;
  backendOnline: boolean;
  wsStatus: WsConnectionState;
  onRetryConnection: () => void;
}> = ({ isLoadingInitial, backendOnline, wsStatus, onRetryConnection }) => {
  if (isLoadingInitial) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono font-medium bg-[#181c23] text-[#d1d5db] border border-[#323947]">
        <Loader2 className="w-3 h-3 animate-spin text-[#d97706]" />
        INIT
      </span>
    );
  }
  if (!backendOnline) {
    return (
      <button
        type="button"
        onClick={onRetryConnection}
        className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono font-semibold bg-[#450a0a] text-[#fca5a5] border border-[#dc2626] hover:bg-[#7f1d1d] transition-colors"
        title="Click to retry backend connection"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#ef4444]" />
        OFFLINE
        <RefreshCw className="w-3 h-3" />
      </button>
    );
  }
  if (wsStatus === "connected") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono font-semibold bg-[#052e16] text-[#86efac] border border-[#16a34a]/60">
        <Radio className="w-3 h-3 text-[#22c55e] animate-pulse" />
        WS LIVE
      </span>
    );
  }
  if (wsStatus === "connecting" || wsStatus === "reconnecting") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono font-semibold bg-[#422006] text-[#fde047] border border-[#ca8a04]/70">
        <Loader2 className="w-3 h-3 animate-spin text-[#facc15]" />
        {wsStatus === "reconnecting" ? "SYNCING" : "CONNECTING"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono font-medium bg-[#181c23] text-[#d1d5db] border border-[#323947]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#16a34a]" />
      API READY
    </span>
  );
};
