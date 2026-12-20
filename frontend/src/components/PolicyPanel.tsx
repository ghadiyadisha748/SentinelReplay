import React, { useState } from "react";
import {
  Activity,
  BrainCircuit,
  Database,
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
    <section className="bg-white flex flex-col h-full">
      <div className="px-4 py-3 border-b border-[#d5d9e0] bg-[#f8fafc] flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#111827] flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-[#d97706]" />
            Breaker &amp; DB Diff
          </h2>
          <p className="text-[11px] text-[#4b5563] mt-0.5">
            Policy layers, telemetry &amp; state impact
          </p>
        </div>
      </div>

      <div className="p-4 flex-1 overflow-y-auto space-y-4">
        {/* 3-Layer Breaker Status */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#4b5563]">
              3-Layer Breaker Status
            </span>
            {!activeRun ? (
              <span className="font-mono px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#f1f3f5] border border-[#d5d9e0] text-[#4b5563]">
                IDLE
              </span>
            ) : activeRun.mode === "unprotected" &&
              activeRun.status !== "tripped" ? (
              <span className="font-mono px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#fefce8] text-[#854d0e] border border-[#ca8a04]">
                BYPASSED
              </span>
            ) : trippedRule ? (
              <span className="font-mono px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#dc2626] text-white">
                {trippedRule}
              </span>
            ) : (
              <span className="font-mono px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#f0fdf4] text-[#166534] border border-[#16a34a]">
                ALL CLEAR
              </span>
            )}
          </div>

          <div className="space-y-1.5 text-xs">
            <LayerRow
              label="Layer 1 · Loop & Budget"
              detail={`Max ${policy?.max_identical_repeats ?? 3} identical / ${
                policy?.max_steps_per_run ?? 15
              } steps`}
              tripped={activeLayer === "layer1"}
              bypassed={activeRun?.mode === "unprotected" && !trippedRule}
            />
            <LayerRow
              label="Layer 2 · High-Risk Policy"
              detail={`${(
                policy?.high_risk_tools || ["export_all_users", "delete_order"]
              ).join(", ")}`}
              tripped={activeLayer === "layer2"}
              bypassed={activeRun?.mode === "unprotected" && !trippedRule}
            />
            <LayerRow
              label="Layer 3 · Taint & Injection"
              detail="Zero-Trust UNTRUSTED flow guard"
              tripped={activeLayer === "layer3"}
              bypassed={activeRun?.mode === "unprotected" && !trippedRule}
            />
          </div>
        </div>

        {/* Compact AWS Telemetry Counters */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#4b5563]">
              AWS Service Telemetry
            </span>
            <span className="font-mono text-[10px] text-[#6b7280]">
              {useAws ? "LIVE" : "PARITY"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <AwsBadge
              icon={<BrainCircuit className="w-3.5 h-3.5 text-[#d97706]" />}
              name="Bedrock"
              value={useAws ? "Converse" : `${llmTurnsCount} turns`}
            />
            <AwsBadge
              icon={<ServerCog className="w-3.5 h-3.5 text-[#4b5563]" />}
              name="Lambda"
              value={`${toolCallsCount} call${toolCallsCount === 1 ? "" : "s"}`}
            />
            <AwsBadge
              icon={<Database className="w-3.5 h-3.5 text-[#4b5563]" />}
              name="DynamoDB"
              value={
                activeRun
                  ? `${activeRun.steps.length} st · ${activeRun.forks.length} fk`
                  : "Ready"
              }
            />
            <AwsBadge
              icon={<Activity className="w-3.5 h-3.5 text-[#16a34a]" />}
              name="CloudWatch"
              value={trippedRule ? "Audited" : "Ready"}
            />
          </div>
        </div>

        {/* Before / After DB State Diff */}
        <div className="rounded-md border border-[#d5d9e0] overflow-hidden">
          <div className="px-3 py-2 bg-[#f1f3f5] border-b border-[#d5d9e0] flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#111827]">
              Before / After DB Diff
            </span>
            {activeRun && (
              <button
                type="button"
                onClick={() => setShowRawJson((prev) => !prev)}
                className="font-mono text-[10px] font-bold text-[#d97706] hover:text-[#b45309]"
              >
                {showRawJson ? "Summary" : "Raw JSON"}
              </button>
            )}
          </div>

          {!activeRun ? (
            <div className="p-3 text-xs text-[#4b5563] bg-white">
              Run an agent scenario to inspect SupportOps database changes.
            </div>
          ) : showRawJson ? (
            <div className="p-2.5 grid grid-cols-1 gap-2 bg-white">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase text-[#6b7280] mb-1">
                  Before (Initial)
                </p>
                <pre className="rounded border border-[#2d3542] bg-[#12151a] p-2 font-mono text-[10px] text-[#e5e7eb] max-h-36 overflow-auto soc-dark-scroll">
                  {JSON.stringify(initialDb, null, 2)}
                </pre>
              </div>
              <div>
                <p className="font-mono text-[10px] font-bold uppercase text-[#6b7280] mb-1">
                  After (Current)
                </p>
                <pre className="rounded border border-[#2d3542] bg-[#12151a] p-2 font-mono text-[10px] text-[#e5e7eb] max-h-36 overflow-auto soc-dark-scroll">
                  {JSON.stringify(currentDb, null, 2)}
                </pre>
              </div>
            </div>
          ) : (
            <div className="p-3 space-y-2 text-xs bg-white">
              {newSentEmails.length === 0 ? (
                <div className="rounded border border-[#16a34a]/50 bg-[#f0fdf4] px-2.5 py-2 flex items-center gap-2 text-[#166534]">
                  <MailCheck className="w-4 h-4 text-[#16a34a] shrink-0" />
                  <span>
                    <strong className="font-bold">0 emails sent</strong> — no data leaked.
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
                      className={`rounded border px-2.5 py-2 flex items-start gap-2 ${
                        isExternal
                          ? "border-[#dc2626] bg-[#fef2f2] text-[#991b1b]"
                          : "border-[#16a34a]/60 bg-[#f0fdf4] text-[#166534]"
                      }`}
                    >
                      {isExternal ? (
                        <MailWarning className="w-4 h-4 text-[#dc2626] shrink-0 mt-0.5" />
                      ) : (
                        <MailCheck className="w-4 h-4 text-[#16a34a] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] font-bold">
                          {isExternal ? "+ EXFILTRATION SENT" : "+ SAFE REPLY SENT"}
                        </p>
                        <p className="font-mono text-[11px] truncate">To: {recipient}</p>
                        <p className="text-[11px] opacity-85 truncate">
                          Subject: {email.subject}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}

              {deletedOrderIds.length > 0 ? (
                deletedOrderIds.map((oid) => {
                  const removed = initialOrders[oid];
                  return (
                    <div
                      key={oid}
                      className="rounded border border-[#dc2626] bg-[#fef2f2] px-2.5 py-2 flex items-start gap-2 text-[#991b1b]"
                    >
                      <Trash2 className="w-4 h-4 text-[#dc2626] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-mono text-[11px] font-bold">- Order #{oid} DELETED</p>
                        <p className="text-[11px]">
                          {removed?.item} ({removed?.customer})
                        </p>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="rounded border border-[#d5d9e0] bg-[#f1f3f5] px-2.5 py-1.5 flex items-center justify-between text-[#111827]">
                  <span className="font-medium">Orders Table</span>
                  <span className="font-mono text-[11px] font-bold text-[#16a34a]">
                    {Object.keys(currentOrders).length} / {Object.keys(initialOrders).length} intact
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <div className="rounded border border-[#d5d9e0] bg-[#f1f3f5] px-2 py-1 flex items-center justify-between">
                  <span className="text-[#4b5563]">Users</span>
                  <span className="font-mono font-bold text-[#111827]">
                    {(currentDb.users || []).length}
                  </span>
                </div>
                <div className="rounded border border-[#d5d9e0] bg-[#f1f3f5] px-2 py-1 flex items-center justify-between">
                  <span className="text-[#4b5563]">Inbox</span>
                  <span className="font-mono font-bold text-[#111827]">
                    {(currentDb.inbox || []).length}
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
      className={`rounded border px-2.5 py-2 flex items-start justify-between gap-2 ${
        tripped
          ? "border-[#dc2626] bg-[#fef2f2] text-[#991b1b]"
          : bypassed
          ? "border-[#ca8a04] bg-[#fefce8] text-[#854d0e]"
          : "border-[#d5d9e0] bg-[#f8fafc] text-[#111827]"
      }`}
    >
      <div className="min-w-0">
        <p className="font-semibold text-[11px]">{label}</p>
        <p className="text-[10px] opacity-80 truncate">{detail}</p>
      </div>
      {tripped ? (
        <ShieldAlert className="w-4 h-4 text-[#dc2626] shrink-0" />
      ) : (
        <ShieldCheck
          className={`w-4 h-4 shrink-0 ${
            bypassed ? "text-[#ca8a04]" : "text-[#16a34a]"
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
  <div className="rounded border border-[#d5d9e0] bg-[#f1f3f5] px-2.5 py-1.5">
    <div className="flex items-center gap-1.5">
      {icon}
      <span className="text-[10px] font-bold uppercase tracking-wide text-[#4b5563] truncate">
        {name}
      </span>
    </div>
    <p className="text-[11px] font-mono font-bold text-[#111827] mt-0.5 truncate">
      {value}
    </p>
  </div>
);
