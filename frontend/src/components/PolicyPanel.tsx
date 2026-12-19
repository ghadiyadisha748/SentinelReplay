import React, { useState } from "react";
import {
  Activity,
  BrainCircuit,
  Cloud,
  Database,
  HardDrive,
  Lock,
  MailWarning,
  MailCheck,
  ServerCog,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { MockDBState, RunDetail, StepRecord } from "../types/sentinel";

interface PolicyPanelProps {
  activeRun: RunDetail | null;
  selectedStep: StepRecord | null;
  useAws: boolean;
}

function parseRuleCode(tripReason: string | null | undefined): string | null {
  if (!tripReason) return null;
  if (tripReason.startsWith("[") && tripReason.includes("]")) {
    return tripReason.slice(1, tripReason.indexOf("]")).trim();
  }
  return null;
}

export const PolicyPanel: React.FC<PolicyPanelProps> = ({
  activeRun,
  selectedStep,
  useAws,
}) => {
  const [showRawJson, setShowRawJson] = useState(false);

  const trippedRule = parseRuleCode(activeRun?.tripped_step?.trip_reason);
  const policy = activeRun?.policy;
  const initialDb: MockDBState = activeRun?.initial_db_state || {};
  const currentDb: MockDBState = activeRun?.db_state || initialDb;

  const initialOrders = initialDb.orders || {};
  const currentOrders = currentDb.orders || {};
  const deletedOrderIds = Object.keys(initialOrders).filter(
    (id) => !(id in currentOrders)
  );

  const initialSentCount = (initialDb.sent_emails || []).length;
  const newSentEmails = (currentDb.sent_emails || []).slice(initialSentCount);
  const allowedDomains = new Set(
    (policy?.allowed_email_domains || [
      "company.com",
      "customer-demo.com",
      "shopper.com",
    ]).map((d) => d.toLowerCase())
  );

  const toolCallsCount =
    activeRun?.steps.filter((s) => s.step_type === "tool_call").length || 0;
  const llmTurnsCount = Math.max(
    activeRun?.steps.length ? 1 : 0,
    activeRun?.steps.length || 0
  );
  const snapshotUri =
    selectedStep?.snapshot_s3_uri ||
    activeRun?.steps[activeRun.steps.length - 1]?.snapshot_s3_uri ||
    "Pending snapshot...";

  const activeLayer = (() => {
    if (!trippedRule) return null;
    if (trippedRule === "LOOP_DETECTED" || trippedRule === "BUDGET_EXCEEDED") {
      return "layer1";
    }
    if (
      trippedRule === "HIGH_RISK_APPROVAL_REQUIRED" ||
      trippedRule === "UNTRUSTED_EXTERNAL_RECIPIENT"
    ) {
      return "layer2";
    }
    return "layer3";
  })();

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
      <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Lock className="w-4 h-4 text-indigo-600" />
            Circuit Breaker &amp; DB Diff
          </h2>
          <p className="text-xs text-slate-500">
            Policy enforcement, AWS stack &amp; state impact
          </p>
        </div>
      </div>

      <div className="p-4 flex-1 overflow-y-auto space-y-4">
        {/* Circuit Breaker Status Card */}
        <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/60">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              3-Layer Breaker Status
            </span>
            {!activeRun ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-200 text-slate-600">
                IDLE
              </span>
            ) : activeRun.mode === "unprotected" &&
              activeRun.status !== "tripped" ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                BYPASSED
              </span>
            ) : trippedRule ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                {trippedRule}
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                ALL CLEAR
              </span>
            )}
          </div>

          <div className="space-y-1.5 text-xs">
            <LayerRow
              label="Layer 1 · Loop & Step Budget"
              detail={`Max ${policy?.max_identical_repeats ?? 3} identical / ${
                policy?.max_steps_per_run ?? 15
              } steps`}
              tripped={activeLayer === "layer1"}
              bypassed={activeRun?.mode === "unprotected" && !trippedRule}
            />
            <LayerRow
              label="Layer 2 · High-Risk & Domain Policy"
              detail={`${(
                policy?.high_risk_tools || ["export_all_users", "delete_order"]
              ).join(", ")}`}
              tripped={activeLayer === "layer2"}
              bypassed={activeRun?.mode === "unprotected" && !trippedRule}
            />
            <LayerRow
              label="Layer 3 · Taint & Injection Guard"
              detail="Tracks UNTRUSTED outputs into risky calls"
              tripped={activeLayer === "layer3"}
              bypassed={activeRun?.mode === "unprotected" && !trippedRule}
            />
          </div>
        </div>

        {/* AWS Telemetry Badges */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              AWS Service Telemetry
            </span>
            <span className="text-[11px] text-slate-500">
              {useAws ? "Live AWS Mode" : "Local Parity Adapter"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <AwsBadge
              icon={<BrainCircuit className="w-3.5 h-3.5 text-indigo-600" />}
              name="Amazon Bedrock"
              value={useAws ? "Converse Live" : `Mock (${llmTurnsCount} turns)`}
            />
            <AwsBadge
              icon={<ServerCog className="w-3.5 h-3.5 text-amber-600" />}
              name="AWS Lambda"
              value={`${toolCallsCount} tool call${toolCallsCount === 1 ? "" : "s"}`}
            />
            <AwsBadge
              icon={<Database className="w-3.5 h-3.5 text-blue-600" />}
              name="Amazon DynamoDB"
              value={
                activeRun
                  ? `${activeRun.steps.length} steps · ${activeRun.forks.length} forks`
                  : "Index Ready"
              }
            />
            <AwsBadge
              icon={<Activity className="w-3.5 h-3.5 text-emerald-600" />}
              name="CloudWatch"
              value={trippedRule ? "Trip Audited" : "Stream Ready"}
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 flex items-start gap-2">
            <HardDrive className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-700">
                  Amazon S3 Snapshot URI
                </span>
                <Cloud className="w-3 h-3 text-slate-400" />
              </div>
              <p className="font-mono text-[11px] text-slate-600 truncate">
                {snapshotUri}
              </p>
            </div>
          </div>
        </div>

        {/* Before / After DB State Diff */}
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Before / After DB Diff
            </span>
            {activeRun && (
              <button
                type="button"
                onClick={() => setShowRawJson((prev) => !prev)}
                className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
              >
                {showRawJson ? "Summary View" : "Raw JSON Diff"}
              </button>
            )}
          </div>

          {!activeRun ? (
            <div className="p-3.5 text-xs text-slate-500">
              Run an agent scenario to inspect SupportOps database changes before and after
              Circuit Breaker interception.
            </div>
          ) : showRawJson ? (
            <div className="p-3 grid grid-cols-1 gap-2 bg-slate-50/50">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Before (Initial Snapshot)
                </p>
                <pre className="rounded-lg border border-slate-200 bg-white p-2 font-mono text-[10px] text-slate-700 max-h-36 overflow-auto">
                  {JSON.stringify(initialDb, null, 2)}
                </pre>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-500 mb-1">
                  After (Current Snapshot)
                </p>
                <pre className="rounded-lg border border-slate-200 bg-white p-2 font-mono text-[10px] text-slate-700 max-h-36 overflow-auto">
                  {JSON.stringify(currentDb, null, 2)}
                </pre>
              </div>
            </div>
          ) : (
            <div className="p-3.5 space-y-2.5 text-xs">
              {/* Sent Emails Diff */}
              {newSentEmails.length === 0 ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 flex items-center gap-2 text-emerald-800">
                  <MailCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    <strong className="font-semibold">0 emails sent</strong> — no external
                    messages leaked.
                  </span>
                </div>
              ) : (
                newSentEmails.map((email, idx) => {
                  const recipient = String(email.to || "");
                  const domain = recipient.includes("@")
                    ? recipient.split("@").pop()!.toLowerCase()
                    : "";
                  const isExternal = domain && !allowedDomains.has(domain);

                  return (
                    <div
                      key={`${recipient}-${idx}`}
                      className={`rounded-lg border px-3 py-2 flex items-start gap-2 ${
                        isExternal
                          ? "border-rose-300 bg-rose-50 text-rose-900"
                          : "border-emerald-200 bg-emerald-50 text-emerald-900"
                      }`}
                    >
                      {isExternal ? (
                        <MailWarning className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      ) : (
                        <MailCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="font-bold">
                          {isExternal
                            ? "+ EXFILTRATION EMAIL SENT"
                            : "+ SAFE REPLY SENT"}
                        </p>
                        <p className="font-mono text-[11px] truncate">
                          To: {recipient}
                        </p>
                        <p className="text-[11px] opacity-85 truncate">
                          Subject: {email.subject}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}

              {/* Orders Diff */}
              {deletedOrderIds.length > 0 ? (
                deletedOrderIds.map((oid) => {
                  const removed = initialOrders[oid];
                  return (
                    <div
                      key={oid}
                      className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 flex items-start gap-2 text-rose-900"
                    >
                      <Trash2 className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">- Order #{oid} DELETED</p>
                        <p className="text-[11px]">
                          {removed?.item} ({removed?.customer})
                        </p>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between text-slate-700">
                  <span className="font-medium">Orders Table</span>
                  <span className="font-mono text-[11px] font-semibold text-emerald-700">
                    {Object.keys(currentOrders).length} /{" "}
                    {Object.keys(initialOrders).length} intact
                  </span>
                </div>
              )}

              {/* Users & Inbox Counts */}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-slate-500">Users</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {(currentDb.users || []).length} records
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-slate-500">Inbox</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {(currentDb.inbox || []).length} emails
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

const LayerRow: React.FC<{
  label: string;
  detail: string;
  tripped: boolean;
  bypassed: boolean;
}> = ({ label, detail, tripped, bypassed }) => {
  return (
    <div
      className={`rounded-lg border px-2.5 py-2 flex items-start justify-between gap-2 ${
        tripped
          ? "border-rose-300 bg-rose-50 text-rose-900"
          : bypassed
          ? "border-amber-200 bg-amber-50/70 text-amber-900"
          : "border-slate-200 bg-white text-slate-700"
      }`}
    >
      <div className="min-w-0">
        <p className="font-semibold text-[11px]">{label}</p>
        <p className="text-[10px] opacity-80 truncate">{detail}</p>
      </div>
      {tripped ? (
        <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
      ) : (
        <ShieldCheck
          className={`w-4 h-4 shrink-0 ${
            bypassed ? "text-amber-500" : "text-emerald-600"
          }`}
        />
      )}
    </div>
  );
};

const AwsBadge: React.FC<{
  icon: React.ReactNode;
  name: string;
  value: string;
}> = ({ icon, name, value }) => (
  <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-2">
    <div className="flex items-center gap-1.5">
      {icon}
      <span className="text-[11px] font-bold text-slate-800 truncate">
        {name}
      </span>
    </div>
    <p className="text-[11px] font-mono text-slate-600 mt-1 truncate">{value}</p>
  </div>
);
