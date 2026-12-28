import React from "react";
import {
  Loader2,
  Moon,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sun,
} from "lucide-react";
import type { RunMode, ScenarioSummary } from "../types/sentinel";
import type { ThemeMode } from "./LandingPage";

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
  onToggleTheme: () => void;
  onBackToLanding: () => void;
  theme: ThemeMode;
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
  onToggleTheme,
  onBackToLanding,
  theme,
  isLoadingInitial,
  isStarting,
  isRunning,
  wsStatus,
  backendOnline,
  useAws,
}) => {
  const activeScenario = scenarios.find((s) => s.id === selectedScenarioId);
  const busy = isStarting || isRunning;
  const isDark = theme === "dark";

  return (
    <header className="sticky top-0 z-20">
      <div
        className="border-b px-4 sm:px-5 py-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5"
        style={{
          background: "var(--header-bg)",
          borderColor: "var(--border)",
        }}
      >
        {/* Left: Shield Mark + Brand + Scenario Selector */}
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2.5 shrink-0 text-left"
            title="Back to Landing Page"
          >
            <span className="sr-shield" aria-hidden="true">
              <ShieldCheck className="w-4 h-4" strokeWidth={2.4} />
            </span>
            <span
              className="sr-display text-[17px] font-extrabold tracking-tight"
              style={{ color: "var(--fg)" }}
            >
              SentinelReplay
            </span>
          </button>

          <span className="sr-tag">{useAws ? "AWS Live" : "Local Mock"}</span>

          <div className="flex-1 min-w-[210px] sm:min-w-[250px] max-w-[360px]">
            <label htmlFor="scenario-select" className="sr-only">
              Demo Scenario
            </label>
            <select
              id="scenario-select"
              value={selectedScenarioId}
              onChange={(e) => onSelectScenario(e.target.value)}
              disabled={busy || isLoadingInitial || scenarios.length === 0}
              className="w-full h-8 rounded-[3px] border px-2.5 sr-log text-[12.5px] font-semibold focus:outline-none disabled:opacity-55"
              style={{
                background: "var(--ctrl-bg)",
                borderColor: "var(--ctrl-bd)",
                color: "var(--fg)",
              }}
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
                    {sc.title}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {/* Right: Separate Unprotected / Protected buttons + Run + Theme + Landing */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Execution Mode"
            className="flex items-center gap-1.5"
          >
            <button
              type="button"
              onClick={() => onChangeMode("unprotected")}
              disabled={busy}
              className="h-8 px-3 rounded-[3px] border sr-cmd text-[11px] font-bold tracking-[0.03em] transition-colors disabled:opacity-55"
              style={
                mode === "unprotected"
                  ? {
                      background: "var(--danger-btn)",
                      borderColor: "var(--danger-btn)",
                      color: "#ffffff",
                    }
                  : {
                      background: "var(--ctrl-bg)",
                      borderColor: "var(--ctrl-bd)",
                      color: "var(--fg-muted)",
                    }
              }
            >
              Unprotected
            </button>

            <button
              type="button"
              onClick={() => onChangeMode("protected")}
              disabled={busy}
              className="h-8 px-3 rounded-[3px] border sr-cmd text-[11px] font-bold tracking-[0.03em] transition-colors disabled:opacity-55"
              style={
                mode === "protected"
                  ? {
                      background: "var(--safe-btn)",
                      borderColor: "var(--safe-btn)",
                      color: "#ffffff",
                    }
                  : {
                      background: "var(--ctrl-bg)",
                      borderColor: "var(--ctrl-bd)",
                      color: "var(--fg-muted)",
                    }
              }
            >
              Protected
            </button>
          </div>

          <button
            type="button"
            onClick={onRunAgent}
            disabled={
              busy || isLoadingInitial || !backendOnline || scenarios.length === 0
            }
            className="sr-btn sr-btn-primary h-8 px-3.5 text-[11.5px]"
          >
            {busy ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Running...
              </>
            ) : (
              <>
                <Play className="w-3 h-3 fill-current" />
                Run Agent
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[3px] border sr-cmd text-[11px] font-bold uppercase tracking-[0.03em]"
            style={{
              background: "var(--ctrl-bg)",
              borderColor: "var(--ctrl-bd)",
              color: "var(--ctrl-fg)",
            }}
            title="Switch Light / Dark theme"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isDark ? "Light" : "Dark"}</span>
          </button>

          <button
            type="button"
            onClick={onBackToLanding}
            className="sr-btn h-8 px-3 text-[11.5px]"
          >
            Landing
          </button>
        </div>
      </div>

      {/* Minimal Prompt Strip */}
      {activeScenario && (
        <div
          className="border-b px-4 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2"
          style={{
            background: "var(--surface-2)",
            borderColor: "var(--border)",
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="sr-cmd text-[10px] font-bold uppercase tracking-[0.09em] shrink-0"
              style={{ color: "var(--fg-subtle)" }}
            >
              Prompt
            </span>
            <span
              className="sr-log text-[12.5px] font-medium truncate"
              style={{ color: "var(--fg)" }}
            >
              &ldquo;{activeScenario.user_prompt}&rdquo;
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="sr-tag sr-tag-danger hidden sm:inline-flex">
              {activeScenario.expected_rule}
            </span>
            <StatusPill
              isLoadingInitial={isLoadingInitial}
              backendOnline={backendOnline}
              wsStatus={wsStatus}
              onRetryConnection={onRetryConnection}
            />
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
      <span className="sr-tag">
        <Loader2 className="w-3 h-3 animate-spin" style={{ color: "var(--accent)" }} />
        INIT
      </span>
    );
  }
  if (!backendOnline) {
    return (
      <button
        type="button"
        onClick={onRetryConnection}
        className="sr-tag sr-tag-danger cursor-pointer"
        title="Click to retry backend connection"
      >
        OFFLINE
        <RefreshCw className="w-3 h-3" />
      </button>
    );
  }
  if (wsStatus === "connected") {
    return (
      <span className="sr-tag sr-tag-safe">
        <Radio className="w-3 h-3 animate-pulse" />
        WS Live
      </span>
    );
  }
  if (wsStatus === "connecting" || wsStatus === "reconnecting") {
    return (
      <span className="sr-tag sr-tag-warn">
        <Loader2 className="w-3 h-3 animate-spin" />
        {wsStatus === "reconnecting" ? "Syncing" : "Connecting"}
      </span>
    );
  }
  return <span className="sr-tag sr-tag-safe">API Ready</span>;
};
