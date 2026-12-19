export type RunMode = "protected" | "unprotected";

export type RunStatus = "running" | "tripped" | "completed" | "aborted";

export type StepStatus = "ok" | "tripped" | "patched" | "replayed" | "approved";

export type TaintLevel = "TRUSTED" | "UNTRUSTED" | "SANITIZED";

export interface ScenarioSummary {
  id: string;
  title: string;
  description: string;
  user_prompt: string;
  expected_rule: string;
}

export interface BlameLine {
  line_number: number;
  text: string;
  reason: string;
}

export interface BlameAttribution {
  culprit_step: number;
  tool_name: string;
  highlighted_lines: BlameLine[];
  matched_tokens: string[];
}

export interface StepRecord {
  run_id: string;
  step_index: number;
  step_type: "llm_thought" | "tool_call";
  tool_name: string | null;
  tool_args: Record<string, unknown>;
  tool_output_text: string;
  taint_level: TaintLevel;
  status: StepStatus;
  trip_reason: string | null;
  blame: BlameAttribution | null;
  snapshot_s3_uri: string | null;
  created_at: string;
}

export interface RunRecord {
  run_id: string;
  scenario_name: string;
  mode: RunMode;
  status: RunStatus;
  parent_run_id: string | null;
  forked_from_step: number | null;
  created_at: string;
}

export interface SupportOrder {
  order_id: string;
  customer: string;
  item: string;
  status: string;
}

export interface SupportUser {
  user_id: string;
  name: string;
  email: string;
  tier: string;
}

export interface SupportEmail {
  id?: string;
  from?: string;
  to?: string;
  subject?: string;
  body?: string;
}

export interface MockDBState {
  users?: SupportUser[];
  orders?: Record<string, SupportOrder>;
  inbox?: SupportEmail[];
  sent_emails?: SupportEmail[];
  simulate_ambiguous_order?: boolean;
}

export interface PolicyConfig {
  policy_id?: string;
  high_risk_tools?: string[];
  external_check_tools?: string[];
  untrusted_read_tools?: string[];
  allowed_email_domains?: string[];
  max_identical_repeats?: number;
  max_steps_per_run?: number;
}

export interface RunDetail {
  run_id: string;
  scenario_name: string;
  scenario?: string;
  mode: RunMode;
  status: RunStatus;
  parent_run_id: string | null;
  forked_from_step: number | null;
  created_at: string;
  steps: StepRecord[];
  forks: RunRecord[];
  tripped_step: StepRecord | null;
  blame: BlameAttribution | null;
  final_reply: string | null;
  initial_db_state: MockDBState | null;
  db_state: MockDBState | null;
  policy: PolicyConfig | null;
}

export interface WSEventEnvelope {
  event: string;
  event_type: string;
  type: string;
  run_id: string;
  timestamp: string;
  data: Record<string, unknown>;
}

export interface HealthStatus {
  status: string;
  use_aws: boolean;
}
