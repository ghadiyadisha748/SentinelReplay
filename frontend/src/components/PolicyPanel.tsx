import React, { useState } from "react";
import { MailCheck, MailWarning, Trash2 } from "lucide-react";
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
    (
      policy?.allowed_email_domains || [
        "company.com",
        "customer-demo.com",
        "shopper.com",
      ]
    ).map((d) => d.toLowerCase())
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

  const isBypassed =
    activeRun?.mode === "unprotected" && !trippedRule;

  const snapshotUri =
    selectedStep?.snapshot_s3_uri ||
    activeRun?.steps[activeRun.steps.length - 1]?.snapshot_s3_uri ||
    "Pending snapshot...";

  return (
    <aside
      className="p-4 sm:p-[18px] flex flex-col gap-5 h-full"
      style={{ background: "var(--surface-2)" }}
    >
      {/* 3-Layer Breaker Status */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2
            className="sr-cmd text-[11px] font-bold uppercase tracking-[0.08em]"
            style={{ color: "var(--fg-muted)" }}
          >
            3-Layer Breaker
          </h2>
          {!activeRun ? (
            <span className="sr-tag">Idle</span>
          ) : isBypassed ? (
            <span className="sr-tag sr-tag-warn">Bypassed</span>
          ) : trippedRule ? (
            <span className="sr-tag sr-tag-danger">
              {activeLayer === "layer1"
                ? "L1"
                : activeLayer === "layer2"
                ? "L2"
                : "L3"}
            </span>
          ) : (
            <span className="sr-tag sr-tag-safe">Clear</span>
          )}
        </div>

        <div className="space-y-2">
          <LayerRow
            label="L1 · Loop & Budget"
            tripped={activeLayer === "layer1"}
            bypassed={Boolean(isBypassed)}
          />
          <LayerRow
            label="L2 · High-Risk Policy"
            tripped={activeLayer === "layer2"}
            bypassed={Boolean(isBypassed)}
          />
          <LayerRow
            label="L3 · Taint & Injection"
            tripped={activeLayer === "layer3"}
            bypassed={Boolean(isBypassed)}
          />
        </div>
      </div>

      {/* DB Diff */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2
            className="sr-cmd text-[11px] font-bold uppercase tracking-[0.08em]"
            style={{ color: "var(--fg-muted)" }}
          >
            DB Diff
          </h2>
          {activeRun ? (
            <button
              type="button"
              onClick={() => setShowRawJson((prev) => !prev)}
              className="sr-cmd text-[10px] font-bold uppercase tracking-[0.05em]"
              style={{ color: "var(--accent)" }}
            >
              {showRawJson ? "Summary" : "Raw JSON"}
            </button>
          ) : (
            <span className="sr-tag">Snapshot</span>
          )}
        </div>

        <div
          className="rounded-[3px] border overflow-hidden"
          style={{
            background: "var(--surface)",
            borderColor: "var(--border)",
          }}
        >
          {!activeRun ? (
            <div
              className="px-3 py-3 sr-log text-[12px]"
              style={{ color: "var(--fg-muted)" }}
            >
              No database state yet.
            </div>
          ) : showRawJson ? (
            <div className="p-2.5 space-y-2">
              <div>
                <p
                  className="sr-cmd text-[10px] font-bold uppercase mb-1"
                  style={{ color: "var(--fg-subtle)" }}
                >
                  Before
                </p>
                <pre
                  className="rounded-[3px] border p-2 sr-log text-[10.5px] max-h-32 overflow-auto"
                  style={{
                    background: "var(--code-bg)",
                    borderColor: "var(--border)",
                    color: "var(--code-fg)",
                  }}
                >
                  {JSON.stringify(initialDb, null, 2)}
                </pre>
              </div>
              <div>
                <p
                  className="sr-cmd text-[10px] font-bold uppercase mb-1"
                  style={{ color: "var(--fg-subtle)" }}
                >
                  After
                </p>
                <pre
                  className="rounded-[3px] border p-2 sr-log text-[10.5px] max-h-32 overflow-auto"
                  style={{
                    background: "var(--code-bg)",
                    borderColor: "var(--border)",
                    color: "var(--code-fg)",
                  }}
                >
                  {JSON.stringify(currentDb, null, 2)}
                </pre>
              </div>
            </div>
          ) : (
            <div>
              {newSentEmails.length === 0 ? (
                <div
                  className="px-3 py-2.5 border-b flex items-center gap-2 sr-cmd text-[10.8px] font-bold"
                  style={{
                    background: "var(--safe-soft)",
                    color: "var(--safe)",
                    borderColor: "var(--border)",
                  }}
                >
                  <MailCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>0 emails sent · No data leaked</span>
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
                      className="px-3 py-2.5 border-b flex items-start gap-2"
                      style={{
                        background: isExternal
                          ? "var(--danger-soft)"
                          : "var(--safe-soft)",
                        color: isExternal ? "var(--danger)" : "var(--safe)",
                        borderColor: "var(--border)",
                      }}
                    >
                      {isExternal ? (
                        <MailWarning className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      ) : (
                        <MailCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="sr-cmd text-[10.5px] font-bold">
                          {isExternal ? "EXFILTRATION SENT" : "SAFE REPLY SENT"}
                        </p>
                        <p className="sr-log text-[11.5px] truncate">{recipient}</p>
                      </div>
                    </div>
                  );
                })
              )}

              {deletedOrderIds.map((oid) => {
                const removed = initialOrders[oid];
                return (
                  <div
                    key={oid}
                    className="px-3 py-2 border-b flex items-start gap-2"
                    style={{
                      background: "var(--danger-soft)",
                      color: "var(--danger)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="sr-cmd text-[10.5px] font-bold">
                        Order #{oid} Deleted
                      </p>
                      <p className="sr-log text-[11.5px] truncate">
                        {removed?.item}
                      </p>
                    </div>
                  </div>
                );
              })}

              <div
                className="px-3 py-2 border-b flex items-center justify-between sr-log text-[12px]"
                style={{
                  borderColor: "var(--border)",
                  color: "var(--fg-muted)",
                }}
              >
                <span>Orders</span>
                <strong
                  className="sr-cmd text-[11.5px] font-bold"
                  style={{ color: "var(--fg)" }}
                >
                  {Object.keys(currentOrders).length} /{" "}
                  {Object.keys(initialOrders).length} intact
                </strong>
              </div>
              <div
                className="px-3 py-2 border-b flex items-center justify-between sr-log text-[12px]"
                style={{
                  borderColor: "var(--border)",
                  color: "var(--fg-muted)",
                }}
              >
                <span>Users</span>
                <strong
                  className="sr-cmd text-[11.5px] font-bold"
                  style={{ color: "var(--fg)" }}
                >
                  {(currentDb.users || []).length} records
                </strong>
              </div>
              <div
                className="px-3 py-2 flex items-center justify-between sr-log text-[12px]"
                style={{ color: "var(--fg-muted)" }}
              >
                <span>Inbox</span>
                <strong
                  className="sr-cmd text-[11.5px] font-bold"
                  style={{ color: "var(--fg)" }}
                >
                  {(currentDb.inbox || []).length} emails
                </strong>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Snapshot URI */}
      <div className="space-y-2">
        <h2
          className="sr-cmd text-[11px] font-bold uppercase tracking-[0.08em]"
          style={{ color: "var(--fg-muted)" }}
        >
          Snapshot URI
        </h2>
        <div
          className="rounded-[3px] border px-2.5 py-2 sr-log text-[11px] leading-[1.5]"
          style={{
            background: "var(--surface)",
            borderColor: "var(--border)",
            color: "var(--fg-muted)",
            overflowWrap: "anywhere",
          }}
        >
          {snapshotUri}
        </div>
      </div>
    </aside>
  );
};

const LayerRow: React.FC<{
  label: string;
  tripped: boolean;
  bypassed: boolean;
}> = ({ label, tripped, bypassed }) => (
  <div
    className="rounded-[3px] border px-3 py-2 flex items-center justify-between gap-2 sr-log text-[12.2px] font-semibold"
    style={
      tripped
        ? {
            background: "var(--danger-soft)",
            borderColor: "var(--danger-bd)",
            color: "var(--danger)",
          }
        : {
            background: "var(--surface)",
            borderColor: "var(--border)",
            color: "var(--fg)",
          }
    }
  >
    <span className="truncate">{label}</span>
    {tripped ? (
      <span className="sr-tag sr-tag-danger">Tripped</span>
    ) : bypassed ? (
      <span className="sr-tag sr-tag-warn">Off</span>
    ) : (
      <span className="sr-tag sr-tag-safe">Pass</span>
    )}
  </div>
);
