import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, RefreshCw, X } from "lucide-react";
import {
  abortRun,
  approveRun,
  fetchHealth,
  fetchRunDetail,
  fetchScenarios,
  getWebSocketUrl,
  patchResumeRun,
  startRun,
} from "./api/client";
import { BlameInspector } from "./components/BlameInspector";
import { LandingPage, type ThemeMode } from "./components/LandingPage";
import { PolicyPanel } from "./components/PolicyPanel";
import {
  ScenarioLauncher,
  type WsConnectionState,
} from "./components/ScenarioLauncher";
import { TimelinePanel } from "./components/TimelinePanel";
import type {
  BlameAttribution,
  MockDBState,
  RunDetail,
  RunMode,
  ScenarioSummary,
  StepRecord,
  WSEventEnvelope,
} from "./types/sentinel";

const MAX_WS_RECONNECT_ATTEMPTS = 5;

function readInitialTheme(): ThemeMode {
  try {
    return localStorage.getItem("sr_carbon_theme") === "light"
      ? "light"
      : "dark";
  } catch {
    return "dark";
  }
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [pageView, setPageView] = useState<"landing" | "console">(() =>
    window.location.hash === "#console" ? "console" : "landing"
  );

  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] =
    useState<string>("prompt_injection");
  const [mode, setMode] = useState<RunMode>("protected");
  const [isLoadingInitial, setIsLoadingInitial] = useState<boolean>(true);
  const [backendOnline, setBackendOnline] = useState<boolean>(false);
  const [useAws, setUseAws] = useState<boolean>(false);

  const [runsById, setRunsById] = useState<Record<string, RunDetail>>({});
  const [rootOrder, setRootOrder] = useState<string[]>([]);
  const [currentRootRunId, setCurrentRootRunId] = useState<string | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [selectedStepIndex, setSelectedStepIndex] = useState<number | null>(
    null
  );

  const [isStarting, setIsStarting] = useState<boolean>(false);
  const [actionLoading, setActionLoading] = useState<
    "patch" | "approve" | "abort" | null
  >(null);
  const [wsStatus, setWsStatus] = useState<WsConnectionState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const activeRunIdRef = useRef<string | null>(null);
  activeRunIdRef.current = activeRunId;
  const runsByIdRef = useRef<Record<string, RunDetail>>({});
  runsByIdRef.current = runsById;
  const manualStepRunRef = useRef<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("sr_carbon_theme", theme);
    } catch {
      // Ignore storage failures in private windows
    }
  }, [theme]);

  useEffect(() => {
    window.location.hash = pageView === "console" ? "#console" : "";
  }, [pageView]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const hydrateRun = useCallback(async (runId: string): Promise<RunDetail> => {
    const detail = await fetchRunDetail(runId);
    setRunsById((prev) => ({ ...prev, [runId]: detail }));
    if (detail.forks && detail.forks.length > 0) {
      const forkDetails = await Promise.all(
        detail.forks.map((f) => fetchRunDetail(f.run_id).catch(() => null))
      );
      setRunsById((prev) => {
        const next = { ...prev };
        for (const fd of forkDetails) {
          if (fd) {
            next[fd.run_id] = fd;
          }
        }
        return next;
      });
    }
    return detail;
  }, []);

  const loadInitialData = useCallback(async () => {
    setIsLoadingInitial(true);
    try {
      const [health, scenarioList] = await Promise.all([
        fetchHealth(),
        fetchScenarios(),
      ]);
      setBackendOnline(true);
      setUseAws(Boolean(health.use_aws));
      setScenarios(scenarioList);
      setErrorMessage(null);
      if (scenarioList.length > 0) {
        setSelectedScenarioId((curr) =>
          scenarioList.some((s) => s.id === curr) ? curr : scenarioList[0].id
        );
      }
    } catch (err) {
      setBackendOnline(false);
      setErrorMessage(
        err instanceof Error
          ? `Cannot reach FastAPI backend: ${err.message}`
          : "Cannot reach FastAPI backend."
      );
    } finally {
      setIsLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  const handleWsEvent = useCallback(
    (streamRunId: string, envelope: WSEventEnvelope) => {
      const evt = envelope.event || envelope.type || envelope.event_type;
      const data = envelope.data || {};

      if (evt === "pong") return;

      if (evt === "run_error") {
        setErrorMessage(
          String(data.error || "Agent execution failed unexpectedly.")
        );
        return;
      }

      if (evt === "run_started") {
        setRunsById((prev) => {
          const existing = prev[streamRunId];
          return {
            ...prev,
            [streamRunId]: {
              run_id: streamRunId,
              scenario_name: String(
                data.scenario_name || existing?.scenario_name || ""
              ),
              mode: (data.mode as RunMode) || existing?.mode || "protected",
              status:
                (data.status as RunDetail["status"]) ||
                existing?.status ||
                "running",
              parent_run_id:
                (data.parent_run_id as string | null) ??
                existing?.parent_run_id ??
                null,
              forked_from_step:
                (data.forked_from_step as number | null) ??
                existing?.forked_from_step ??
                null,
              created_at: String(
                data.created_at ||
                  existing?.created_at ||
                  new Date().toISOString()
              ),
              steps: existing?.steps || [],
              forks: existing?.forks || [],
              tripped_step: existing?.tripped_step || null,
              blame: existing?.blame || null,
              final_reply: existing?.final_reply || null,
              initial_db_state: existing?.initial_db_state || null,
              db_state: existing?.db_state || null,
              policy: existing?.policy || null,
            },
          };
        });
        return;
      }

      if (evt === "step_added") {
        const step = data as unknown as StepRecord;
        const alreadyKnown = Boolean(
          runsByIdRef.current[streamRunId]?.steps.some(
            (s) => s.step_index === step.step_index
          )
        );
        setRunsById((prev) => {
          const existing = prev[streamRunId];
          if (!existing) return prev;
          const filtered = existing.steps.filter(
            (s) => s.step_index !== step.step_index
          );
          const nextSteps = [...filtered, step].sort(
            (a, b) => a.step_index - b.step_index
          );
          return {
            ...prev,
            [streamRunId]: {
              ...existing,
              steps: nextSteps,
              tripped_step:
                step.status === "tripped" ? step : existing.tripped_step,
            },
          };
        });
        if (
          activeRunIdRef.current === streamRunId &&
          !alreadyKnown &&
          manualStepRunRef.current !== streamRunId
        ) {
          setSelectedStepIndex(step.step_index);
        }
        return;
      }

      if (evt === "circuit_tripped") {
        setRunsById((prev) => {
          const existing = prev[streamRunId];
          if (!existing) return prev;
          return { ...prev, [streamRunId]: { ...existing, status: "tripped" } };
        });
        void hydrateRun(streamRunId).then((detail) => {
          if (
            activeRunIdRef.current === streamRunId &&
            manualStepRunRef.current !== streamRunId
          ) {
            if (detail.blame?.culprit_step) {
              setSelectedStepIndex(detail.blame.culprit_step);
            } else if (detail.tripped_step) {
              setSelectedStepIndex(detail.tripped_step.step_index);
            }
          }
        });
        return;
      }

      if (evt === "blame_attributed") {
        const blame = data as unknown as BlameAttribution;
        setRunsById((prev) => {
          const existing = prev[streamRunId];
          if (!existing) return prev;
          return { ...prev, [streamRunId]: { ...existing, blame } };
        });
        if (
          activeRunIdRef.current === streamRunId &&
          blame?.culprit_step &&
          manualStepRunRef.current !== streamRunId
        ) {
          setSelectedStepIndex(blame.culprit_step);
        }
        return;
      }

      if (evt === "run_completed") {
        setRunsById((prev) => {
          const existing = prev[streamRunId];
          if (!existing) return prev;
          return {
            ...prev,
            [streamRunId]: {
              ...existing,
              status: "completed",
              final_reply: String(
                data.final_reply || existing.final_reply || ""
              ),
              db_state:
                (data.final_db_state as MockDBState) || existing.db_state,
            },
          };
        });
        void hydrateRun(streamRunId);
        return;
      }

      if (evt === "run_aborted") {
        setRunsById((prev) => {
          const existing = prev[streamRunId];
          if (!existing) return prev;
          return { ...prev, [streamRunId]: { ...existing, status: "aborted" } };
        });
        void hydrateRun(streamRunId);
        return;
      }

      if (evt === "run_forked") {
        const parentId = String(data.parent_run_id || streamRunId);
        const newRunId = String(data.new_run_id || "");
        void hydrateRun(parentId);
        if (newRunId && newRunId !== streamRunId) {
          void hydrateRun(newRunId);
        }
      }
    },
    [hydrateRun]
  );

  const clearWsTimers = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (heartbeatTimerRef.current !== null) {
      window.clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
  }, []);

  const closeWebSocket = useCallback(() => {
    clearWsTimers();
    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onmessage = null;
      wsRef.current.onerror = null;
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
  }, [clearWsTimers]);

  const connectWebSocket = useCallback(
    (runId: string, isReconnect = false) => {
      closeWebSocket();

      if (!isReconnect) {
        reconnectAttemptsRef.current = 0;
        setWsStatus("connecting");
      } else {
        setWsStatus("reconnecting");
      }

      const ws = new WebSocket(getWebSocketUrl(runId));
      wsRef.current = ws;

      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        const wasReconnect = reconnectAttemptsRef.current > 0;
        reconnectAttemptsRef.current = 0;
        setWsStatus("connected");
        setBackendOnline(true);

        if (wasReconnect) {
          void hydrateRun(runId).catch(() => {});
        }

        heartbeatTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as WSEventEnvelope;
          handleWsEvent(runId, parsed);
        } catch {
          // Ignore malformed non-JSON frames
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        setWsStatus("disconnected");
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        clearWsTimers();
        wsRef.current = null;

        const currentRun = runsByIdRef.current[runId];
        const isTerminal =
          currentRun?.status === "completed" || currentRun?.status === "aborted";
        if (
          activeRunIdRef.current === runId &&
          !isTerminal &&
          reconnectAttemptsRef.current < MAX_WS_RECONNECT_ATTEMPTS
        ) {
          const attempt = reconnectAttemptsRef.current + 1;
          reconnectAttemptsRef.current = attempt;
          const delayMs = Math.min(1000 * 2 ** (attempt - 1), 10000);
          setWsStatus("reconnecting");
          reconnectTimerRef.current = window.setTimeout(() => {
            if (activeRunIdRef.current === runId) {
              connectWebSocket(runId, true);
            }
          }, delayMs);
        } else {
          setWsStatus("disconnected");
        }
      };
    },
    [clearWsTimers, closeWebSocket, handleWsEvent, hydrateRun]
  );

  useEffect(() => {
    return () => {
      closeWebSocket();
    };
  }, [closeWebSocket]);

  const handleRunAgent = async () => {
    setErrorMessage(null);
    setIsStarting(true);
    manualStepRunRef.current = null;
    try {
      const res = await startRun(selectedScenarioId, mode, true);
      const rid = res.run_id;

      const shellRun: RunDetail = {
        run_id: rid,
        scenario_name: res.scenario_name || selectedScenarioId,
        mode: res.mode || mode,
        status: "running",
        parent_run_id: null,
        forked_from_step: null,
        created_at: new Date().toISOString(),
        steps: [],
        forks: [],
        tripped_step: null,
        blame: null,
        final_reply: null,
        initial_db_state: null,
        db_state: null,
        policy: null,
      };

      setRunsById((prev) => ({ ...prev, [rid]: shellRun }));
      setRootOrder((prev) =>
        [rid, ...prev.filter((id) => id !== rid)].slice(0, 8)
      );
      setCurrentRootRunId(rid);
      setActiveRunId(rid);
      setSelectedStepIndex(null);

      connectWebSocket(rid);
      window.setTimeout(() => {
        void hydrateRun(rid)
          .then((detail) => {
            if (activeRunIdRef.current === rid) {
              if (detail.blame?.culprit_step) {
                setSelectedStepIndex(detail.blame.culprit_step);
              } else if (detail.steps.length > 0) {
                setSelectedStepIndex(
                  detail.steps[detail.steps.length - 1].step_index
                );
              }
            }
          })
          .catch(() => {});
      }, 150);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to start agent run."
      );
    } finally {
      setIsStarting(false);
    }
  };

  const handlePatchResume = async (
    targetStep: number,
    patchedOutput: string
  ) => {
    if (!activeRunId) return;
    setErrorMessage(null);
    setActionLoading("patch");
    try {
      const parentId = activeRunId;
      const res = await patchResumeRun(parentId, targetStep, patchedOutput);
      const newRunId = res.new_run_id || res.run_id;

      await Promise.all([hydrateRun(parentId), hydrateRun(newRunId)]);
      manualStepRunRef.current = newRunId;
      setActiveRunId(newRunId);
      setSelectedStepIndex(targetStep);
      closeWebSocket();
      setWsStatus("idle");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to patch and resume run."
      );
    } finally {
      setActionLoading(null);
    }
  };

  const handleApprove = async (stepIndex: number) => {
    if (!activeRunId) return;
    setErrorMessage(null);
    setActionLoading("approve");
    try {
      const res = await approveRun(activeRunId, stepIndex);
      const detail = await hydrateRun(activeRunId);
      const lastStep =
        detail.steps[detail.steps.length - 1]?.step_index ??
        res.steps?.[res.steps.length - 1]?.step_index ??
        stepIndex;
      setSelectedStepIndex(lastStep);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to approve step."
      );
    } finally {
      setActionLoading(null);
    }
  };

  const handleAbort = async () => {
    if (!activeRunId) return;
    setErrorMessage(null);
    setActionLoading("abort");
    try {
      await abortRun(activeRunId);
      await hydrateRun(activeRunId);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to abort run."
      );
    } finally {
      setActionLoading(null);
    }
  };

  const handleSelectStep = (runId: string, stepIndex: number) => {
    const isSameRun = activeRunId === runId;
    manualStepRunRef.current = runId;
    setActiveRunId(runId);
    setSelectedStepIndex(stepIndex);

    if (!isSameRun) {
      const target = runsById[runId];
      const isTerminal =
        target?.status === "completed" || target?.status === "aborted";
      if (isTerminal) {
        closeWebSocket();
        setWsStatus("idle");
      } else {
        connectWebSocket(runId);
      }
    }
  };

  const handleSwitchRootRun = (rootId: string) => {
    setCurrentRootRunId(rootId);
    const root = runsById[rootId];
    const latestFork =
      root && root.forks.length > 0
        ? runsById[root.forks[root.forks.length - 1].run_id]
        : null;
    const targetRun = latestFork || root;
    if (targetRun) {
      manualStepRunRef.current = null;
      setActiveRunId(targetRun.run_id);
      if (targetRun.blame?.culprit_step) {
        setSelectedStepIndex(targetRun.blame.culprit_step);
      } else if (targetRun.steps.length > 0) {
        setSelectedStepIndex(
          targetRun.steps[targetRun.steps.length - 1].step_index
        );
      } else {
        setSelectedStepIndex(null);
      }
      const isTerminal =
        targetRun.status === "completed" || targetRun.status === "aborted";
      if (isTerminal) {
        closeWebSocket();
        setWsStatus("idle");
      } else {
        connectWebSocket(targetRun.run_id);
      }
    }
  };

  const rootRun = currentRootRunId ? runsById[currentRootRunId] || null : null;
  const forkRuns = useMemo(() => {
    if (!rootRun) return [];
    return rootRun.forks
      .map((f) => runsById[f.run_id])
      .filter((r): r is RunDetail => Boolean(r));
  }, [rootRun, runsById]);

  const recentRuns = useMemo(
    () =>
      rootOrder
        .map((id) => runsById[id])
        .filter((r): r is RunDetail => Boolean(r)),
    [rootOrder, runsById]
  );

  const activeRun = activeRunId ? runsById[activeRunId] || null : null;
  const selectedStep = useMemo(() => {
    if (!activeRun || activeRun.steps.length === 0) return null;
    if (selectedStepIndex !== null) {
      const found = activeRun.steps.find(
        (s) => s.step_index === selectedStepIndex
      );
      if (found) return found;
    }
    return activeRun.steps[activeRun.steps.length - 1];
  }, [activeRun, selectedStepIndex]);

  const isRunning = activeRun?.status === "running";
  const toolCallsCount =
    activeRun?.steps.filter((s) => s.step_type === "tool_call").length || 0;
  const llmTurnsCount = activeRun?.steps.length || 0;
  const trippedRule = activeRun?.tripped_step?.trip_reason;

  if (pageView === "landing") {
    return (
      <LandingPage
        theme={theme}
        onToggleTheme={toggleTheme}
        onLaunchConsole={() => setPageView("console")}
      />
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: "var(--bg)", color: "var(--fg)" }}
    >
      <ScenarioLauncher
        scenarios={scenarios}
        selectedScenarioId={selectedScenarioId}
        onSelectScenario={setSelectedScenarioId}
        mode={mode}
        onChangeMode={setMode}
        onRunAgent={handleRunAgent}
        onRetryConnection={() => void loadInitialData()}
        onToggleTheme={toggleTheme}
        onBackToLanding={() => setPageView("landing")}
        theme={theme}
        isLoadingInitial={isLoadingInitial}
        isStarting={isStarting}
        isRunning={isRunning}
        wsStatus={wsStatus}
        backendOnline={backendOnline}
        useAws={useAws}
      />

      {errorMessage && (
        <div className="w-full px-4 sm:px-5 pt-3" style={{ background: "var(--bg)" }}>
          <div
            className="rounded-[3px] border px-3.5 py-2 flex items-center justify-between gap-3 sr-log text-[12px]"
            style={{
              background: "var(--danger-soft)",
              borderColor: "var(--danger-bd)",
              color: "var(--danger)",
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="font-medium truncate">{errorMessage}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!backendOnline && (
                <button
                  type="button"
                  onClick={() => void loadInitialData()}
                  className="sr-btn sr-btn-sm sr-btn-danger-outline"
                >
                  <RefreshCw className="w-3 h-3" />
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                aria-label="Dismiss error"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Carbon SOC Console Grid: Horizontal Top Path + Wide Diff + Right Rail */}
      <main className="flex-1 w-full flex flex-col">
        <TimelinePanel
          rootRun={rootRun}
          forkRuns={forkRuns}
          recentRuns={recentRuns}
          activeRunId={activeRunId}
          selectedStepIndex={selectedStep?.step_index ?? null}
          onSelectStep={handleSelectStep}
          onSwitchRootRun={handleSwitchRootRun}
        />

        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_308px]">
          <div className="flex flex-col min-w-0">
            <BlameInspector
              activeRun={activeRun}
              selectedStep={selectedStep}
              onSelectStepIndex={setSelectedStepIndex}
              onPatchResume={handlePatchResume}
              onApprove={handleApprove}
              onAbort={handleAbort}
              actionLoading={actionLoading}
            />
          </div>

          <div
            className="border-t lg:border-t-0 lg:border-l flex flex-col"
            style={{ borderColor: "var(--border)" }}
          >
            <PolicyPanel
              activeRun={activeRun}
              selectedStep={selectedStep}
              useAws={useAws}
            />
          </div>
        </div>
      </main>

      {/* Compact Telemetry Footer */}
      <footer
        className="border-t px-4 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-3 sr-log text-[11.5px]"
        style={{
          background: "var(--header-bg)",
          borderColor: "var(--border)",
          color: "var(--fg-muted)",
        }}
      >
        <div className="flex flex-wrap items-center gap-5">
          <span>
            Bedrock{" "}
            <strong className="sr-cmd text-[11px] font-bold" style={{ color: "var(--fg)" }}>
              {useAws ? "Converse" : `${llmTurnsCount} turns`}
            </strong>
          </span>
          <span>
            Lambda{" "}
            <strong className="sr-cmd text-[11px] font-bold" style={{ color: "var(--fg)" }}>
              {toolCallsCount} call{toolCallsCount === 1 ? "" : "s"}
            </strong>
          </span>
          <span>
            DynamoDB{" "}
            <strong className="sr-cmd text-[11px] font-bold" style={{ color: "var(--fg)" }}>
              {activeRun
                ? `${activeRun.steps.length} st · ${activeRun.forks.length} fk`
                : "Ready"}
            </strong>
          </span>
          <span>
            CloudWatch{" "}
            <strong className="sr-cmd text-[11px] font-bold" style={{ color: "var(--fg)" }}>
              {trippedRule ? "Audited" : "Ready"}
            </strong>
          </span>
        </div>

        <span className="sr-cmd text-[10.5px] font-bold uppercase tracking-[0.05em]">
          Mode: {mode} · {useAws ? "AWS Live" : "Local Parity"}
        </span>
      </footer>
    </div>
  );
}

export default App;
