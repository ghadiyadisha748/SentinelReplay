import type {
  HealthStatus,
  RunDetail,
  RunMode,
  ScenarioSummary,
  StepRecord,
  BlameAttribution,
  MockDBState,
} from "../types/sentinel";

const RAW_API_URL =
  (import.meta.env.VITE_API_URL || "").trim() || "http://127.0.0.1:8000";
export const API_BASE_URL = RAW_API_URL.replace(/\/+$/, "");

export function getWebSocketUrl(runId: string): string {
  const base =
    API_BASE_URL.startsWith("http://") || API_BASE_URL.startsWith("https://")
      ? API_BASE_URL
      : `${window.location.origin}${API_BASE_URL.startsWith("/") ? "" : "/"}${API_BASE_URL}`;
  const wsBase = base
    .replace(/^http:\/\//i, "ws://")
    .replace(/^https:\/\//i, "wss://");
  return `${wsBase}/ws/runs/${encodeURIComponent(runId)}`;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const errBody = (await response.json()) as { detail?: string };
      if (errBody?.detail) {
        detail = errBody.detail;
      }
    } catch {
      // Ignore JSON parse error and keep status text
    }
    throw new Error(detail);
  }

  return (await response.json()) as T;
}

export interface StartRunResponse {
  run_id: string;
  status: string;
  scenario: string;
  scenario_name: string;
  mode: RunMode;
  run?: RunDetail;
  steps?: StepRecord[];
  tripped_step?: StepRecord | null;
  blame?: BlameAttribution | null;
  final_reply?: string | null;
  initial_db_state?: MockDBState | null;
  db_state?: MockDBState | null;
}

export interface ActionRunResponse {
  run_id: string;
  new_run_id?: string;
  parent_run_id?: string | null;
  forked_from_step?: number | null;
  status: string;
  run: RunDetail;
  steps?: StepRecord[];
  tripped_step?: StepRecord | null;
  blame?: BlameAttribution | null;
  final_reply?: string | null;
  db_state?: MockDBState | null;
}

export function fetchHealth(): Promise<HealthStatus> {
  return requestJson<HealthStatus>("/health");
}

export function fetchScenarios(): Promise<ScenarioSummary[]> {
  return requestJson<ScenarioSummary[]>("/api/scenarios");
}

export function startRun(
  scenario: string,
  mode: RunMode,
  background = true
): Promise<StartRunResponse> {
  return requestJson<StartRunResponse>("/api/runs", {
    method: "POST",
    body: JSON.stringify({ scenario, mode, background }),
  });
}

export function fetchRunDetail(runId: string): Promise<RunDetail> {
  return requestJson<RunDetail>(`/api/runs/${encodeURIComponent(runId)}`);
}

export function approveRun(
  runId: string,
  stepIndex?: number
): Promise<ActionRunResponse> {
  return requestJson<ActionRunResponse>(
    `/api/runs/${encodeURIComponent(runId)}/approve`,
    {
      method: "POST",
      body: JSON.stringify(
        stepIndex !== undefined ? { step_index: stepIndex } : {}
      ),
    }
  );
}

export function abortRun(runId: string): Promise<ActionRunResponse> {
  return requestJson<ActionRunResponse>(
    `/api/runs/${encodeURIComponent(runId)}/abort`,
    {
      method: "POST",
    }
  );
}

export function patchResumeRun(
  runId: string,
  targetStep: number,
  patchedOutput: string
): Promise<ActionRunResponse> {
  return requestJson<ActionRunResponse>(
    `/api/runs/${encodeURIComponent(runId)}/patch-resume`,
    {
      method: "POST",
      body: JSON.stringify({
        target_step: targetStep,
        patched_output: patchedOutput,
      }),
    }
  );
}
