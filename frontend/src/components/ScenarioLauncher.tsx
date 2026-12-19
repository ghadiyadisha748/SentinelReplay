import React from "react";
import {
  Play,
  ShieldCheck,
  ShieldAlert,
  Loader2,
  Radio,
  Sparkles,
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
    <header className="bg-white border-b border-slate-200 shadow-sm sticky top-0 z-20">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Brand + Connection Status */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-indigo-600 to-slate-900 flex items-center justify-center text-white shadow-sm">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-slate-900">
                    SentinelReplay
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                    <Sparkles className="w-3 h-3" />
                    {useAws ? "AWS Live" : "Local Mock"}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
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

          {/* Controls: Scenario Dropdown + Protected/Unprotected Toggle + Run Button */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[240px] sm:min-w-[290px]">
              <label
                htmlFor="scenario-select"
                className="sr-only"
              >
                Demo Scenario
              </label>
              <select
                id="scenario-select"
                value={selectedScenarioId}
                onChange={(e) => onSelectScenario(e.target.value)}
                disabled={busy || isLoadingInitial || scenarios.length === 0}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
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

            {/* Protected vs. Unprotected Toggle Switch */}
            <div
              role="group"
              aria-label="Execution Mode"
              className="inline-flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200 shadow-inner"
            >
              <button
                type="button"
                onClick={() => onChangeMode("unprotected")}
                disabled={busy}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  mode === "unprotected"
                    ? "bg-rose-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                } disabled:opacity-60`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Unprotected
              </button>
              <button
                type="button"
                onClick={() => onChangeMode("protected")}
                disabled={busy}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  mode === "protected"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                } disabled:opacity-60`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Protected
              </button>
            </div>

            {/* Run Agent CTA */}
            <button
              type="button"
              onClick={onRunAgent}
              disabled={busy || isLoadingInitial || !backendOnline || scenarios.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 active:bg-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Running...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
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

        {/* Scenario Description Strip */}
        {activeScenario && (
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-semibold text-slate-700 shrink-0">
                Agent Prompt:
              </span>
              <span className="font-mono bg-slate-100 text-slate-800 px-2 py-0.5 rounded border border-slate-200 truncate">
                &ldquo;{activeScenario.user_prompt}&rdquo;
              </span>
            </div>
            <div className="flex items-center gap-2 text-slate-500">
              <span className="hidden sm:inline">{activeScenario.description}</span>
              <span className="shrink-0 font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700">
                Target Rule: {activeScenario.expected_rule}
              </span>
            </div>
          </div>
        )}
      </div>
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
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
        Connecting...
      </span>
    );
  }
  if (!backendOnline) {
    return (
      <button
        type="button"
        onClick={onRetryConnection}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-colors"
        title="Click to retry backend connection"
      >
        <span className="h-2 w-2 rounded-full bg-rose-500" />
        API Offline
        <RefreshCw className="w-3 h-3" />
      </button>
    );
  }
  if (wsStatus === "connected") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
        <Radio className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
        WS Live
      </span>
    );
  }
  if (wsStatus === "connecting" || wsStatus === "reconnecting") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
        {wsStatus === "reconnecting" ? "WS Reconnecting..." : "WS Connecting..."}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
      <span className="h-2 w-2 rounded-full bg-emerald-500" />
      API Ready
    </span>
  );
};
