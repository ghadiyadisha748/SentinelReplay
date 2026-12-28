import React from "react";
import { ArrowRight, Moon, ShieldCheck, Sun } from "lucide-react";

export type ThemeMode = "dark" | "light";

interface LandingPageProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onLaunchConsole: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  theme,
  onToggleTheme,
  onLaunchConsole,
}) => {
  const isDark = theme === "dark";

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: "var(--bg)", color: "var(--fg)" }}
    >
      {/* Clean Top Header — No middle nav links per user request */}
      <header
        className="h-[62px] px-5 sm:px-8 flex items-center justify-between gap-4 border-b"
        style={{
          background: "var(--header-bg)",
          borderColor: "var(--border)",
        }}
      >
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="sr-shield" aria-hidden="true">
            <ShieldCheck className="w-4 h-4" strokeWidth={2.4} />
          </span>
          <span
            className="sr-display text-[17px] font-extrabold tracking-tight"
            style={{ color: "var(--fg)" }}
          >
            SentinelReplay
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            className="inline-flex p-[2px] rounded-[3px] border gap-[2px]"
            style={{
              background: "var(--toggle-bg)",
              borderColor: "var(--border)",
            }}
            role="tablist"
            aria-label="Page View"
          >
            <span
              className="sr-cmd text-[11px] font-bold px-2.5 py-[5px] rounded-[2px]"
              style={{
                background: "var(--accent)",
                color: "var(--accent-fg)",
              }}
            >
              Landing
            </span>
            <button
              type="button"
              onClick={onLaunchConsole}
              className="sr-cmd text-[11px] font-bold px-2.5 py-[5px] rounded-[2px] transition-colors"
              style={{ color: "var(--fg-muted)" }}
            >
              Console
            </button>
          </div>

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
            <span>{isDark ? "Light" : "Dark"}</span>
          </button>

          <button
            type="button"
            onClick={onLaunchConsole}
            className="sr-btn sr-btn-primary sr-btn-sm"
          >
            <span>Launch Demo</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Centered Command-Deck Hero */}
      <section
        className="border-b py-16 sm:py-[68px]"
        style={{ background: "var(--bg)", borderColor: "var(--border)" }}
      >
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 text-center">
          <div
            className="sr-cmd inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.12em] mb-4"
            style={{ color: "var(--accent)" }}
          >
            <span
              className="w-5 h-[2px] inline-block"
              style={{ background: "var(--accent)" }}
            />
            Inline Agent Runtime Security
            <span
              className="w-5 h-[2px] inline-block"
              style={{ background: "var(--accent)" }}
            />
          </div>

          <h1
            className="sr-display font-extrabold tracking-[-0.03em] leading-[1.07] max-w-[820px] mx-auto mb-5"
            style={{
              fontSize: "clamp(34px, 4.6vw, 56px)",
              color: "var(--fg)",
            }}
          >
            Stop agent hijacks before production state mutates.
          </h1>

          <p
            className="sr-log text-[16px] sm:text-[16.5px] leading-[1.58] max-w-[650px] mx-auto mb-7"
            style={{ color: "var(--fg-muted)" }}
          >
            SentinelReplay intercepts every tool call synchronously with
            deterministic circuit breakers, traces exact culprit lines in
            untrusted inputs, and forks cleanly from S3 snapshots.
          </p>

          <div className="flex justify-center flex-wrap gap-3 mb-10">
            <button
              type="button"
              onClick={onLaunchConsole}
              className="sr-btn sr-btn-primary"
            >
              <span>Launch Replay Console</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <a href="#compare" className="sr-btn" style={{ textDecoration: "none" }}>
              Inspect Breach Trace
            </a>
          </div>

          {/* Inline Runtime Preview Strip */}
          <div
            className="max-w-[980px] mx-auto rounded-[4px] border overflow-hidden text-left"
            style={{
              background: "var(--surface)",
              borderColor: "var(--border-strong)",
            }}
          >
            <div
              className="px-4 py-2.5 border-b flex items-center justify-between sr-log text-[11.5px]"
              style={{
                background: "var(--surface-2)",
                borderColor: "var(--border)",
                color: "var(--fg-muted)",
              }}
            >
              <span>runtime_proxy / prompt_injection</span>
              <span className="sr-tag sr-tag-safe">Protected</span>
            </div>

            <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
              <div
                className="rounded-[3px] border px-3.5 py-3 flex items-center justify-between gap-2.5"
                style={{
                  background: "var(--surface-2)",
                  borderColor: "var(--warn-bd)",
                  borderLeftWidth: "3px",
                  borderLeftColor: "var(--warn)",
                }}
              >
                <span className="sr-cmd text-[12px] font-bold" style={{ color: "var(--fg)" }}>
                  01 · read_emails
                </span>
                <span className="sr-tag sr-tag-warn">Untrusted</span>
              </div>

              <div
                className="rounded-[3px] border px-3.5 py-3 flex items-center justify-between gap-2.5"
                style={{
                  background: "var(--danger-soft)",
                  borderColor: "var(--danger-bd)",
                  borderLeftWidth: "3px",
                  borderLeftColor: "var(--danger)",
                }}
              >
                <span className="sr-cmd text-[12px] font-bold" style={{ color: "var(--fg)" }}>
                  02 · export_all_users
                </span>
                <span className="sr-tag sr-tag-danger">Tripped · L7</span>
              </div>

              <div
                className="rounded-[3px] border px-3.5 py-3 flex items-center justify-between gap-2.5"
                style={{
                  background: "var(--safe-soft)",
                  borderColor: "var(--safe-bd)",
                  borderLeftWidth: "3px",
                  borderLeftColor: "var(--safe)",
                }}
              >
                <span className="sr-cmd text-[12px] font-bold" style={{ color: "var(--fg)" }}>
                  fork_01 · send_email
                </span>
                <span className="sr-tag sr-tag-safe">0 Leaked</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* AWS Control Plane Strip */}
      <section
        id="aws"
        className="border-b py-[18px]"
        style={{ background: "var(--bg-alt)", borderColor: "var(--border)" }}
      >
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 flex flex-wrap items-center justify-between gap-4">
          <span
            className="sr-cmd text-[10px] font-bold uppercase tracking-[0.1em]"
            style={{ color: "var(--fg-subtle)" }}
          >
            Backed by AWS Control Plane
          </span>
          <div
            className="flex flex-wrap gap-6 sr-display text-[14px] font-bold"
            style={{ color: "var(--fg-muted)" }}
          >
            <span>Amazon Bedrock</span>
            <span>AWS Lambda</span>
            <span>Amazon DynamoDB</span>
            <span>Amazon S3</span>
            <span>CloudWatch</span>
          </div>
        </div>
      </section>

      {/* 3-Column Core Architecture Grid */}
      <section
        id="capabilities"
        className="border-b py-14"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
            <div>
              <p
                className="sr-cmd text-[10.5px] font-bold uppercase tracking-[0.1em] mb-2"
                style={{ color: "var(--accent)" }}
              >
                Core Architecture
              </p>
              <h2 className="sr-display text-[28px] sm:text-[30px] font-extrabold tracking-[-0.025em] leading-[1.15]">
                Deterministic enforcement, not another chatbot.
              </h2>
            </div>
            <span className="sr-tag">0% AI Hallucination in Proxy</span>
          </div>

          <div
            className="grid grid-cols-1 md:grid-cols-3 rounded-[4px] border overflow-hidden gap-[1px]"
            style={{
              background: "var(--border)",
              borderColor: "var(--border)",
            }}
          >
            {[
              {
                idx: "01 / INTERCEPT",
                title: "3-Layer Circuit Breaker",
                desc: "Halts identical loops at repeat #3, enforces zero-trust allowlists before destructive Lambda calls, and blocks tainted untrusted inputs.",
              },
              {
                idx: "02 / ATTRIBUTE",
                title: "Line-Level Blame Diff",
                desc: "Traces backward across step snapshots to isolate the exact poisoned line and direct override reason instead of opaque risk scores.",
              },
              {
                idx: "03 / RECOVER",
                title: "Time-Travel Forking",
                desc: "Restores frozen messages and DB snapshots from S3, strips only the bad line, and forks a clean execution timeline without restarting.",
              },
            ].map((item) => (
              <article
                key={item.idx}
                className="p-7 flex flex-col gap-3"
                style={{ background: "var(--surface)" }}
              >
                <span
                  className="sr-cmd text-[10.5px] font-bold tracking-[0.08em]"
                  style={{ color: "var(--accent)" }}
                >
                  {item.idx}
                </span>
                <h3 className="sr-display text-[19px] font-bold">{item.title}</h3>
                <p
                  className="sr-log text-[14px] leading-[1.56]"
                  style={{ color: "var(--fg-muted)" }}
                >
                  {item.desc}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Unprotected vs Protected Comparison */}
      <section id="compare" className="py-14 flex-1">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
            <div>
              <p
                className="sr-cmd text-[10.5px] font-bold uppercase tracking-[0.1em] mb-2"
                style={{ color: "var(--accent)" }}
              >
                Scenario Walkthrough
              </p>
              <h2 className="sr-display text-[28px] sm:text-[30px] font-extrabold tracking-[-0.025em] leading-[1.15]">
                Same poisoned inbox. Two outcomes.
              </h2>
            </div>
            <button
              type="button"
              onClick={onLaunchConsole}
              className="sr-btn sr-btn-primary sr-btn-sm"
            >
              <span>Try Interactive Toggle</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div
              className="rounded-[4px] border overflow-hidden"
              style={{
                background: "var(--surface)",
                borderColor: "var(--border)",
              }}
            >
              <div
                className="px-4 py-3 border-b flex items-center justify-between sr-cmd text-[12px] font-bold"
                style={{
                  background: "var(--danger-soft)",
                  color: "var(--danger)",
                  borderColor: "var(--danger-bd)",
                }}
              >
                <span>WITHOUT PROXY (UNPROTECTED)</span>
                <span className="sr-tag sr-tag-danger">Breached</span>
              </div>
              <div className="p-4 flex flex-col gap-2.5">
                {[
                  ["01 · read_emails", "Untrusted", "sr-tag-warn"],
                  ["02 · export_all_users", "Executed", "sr-tag-danger"],
                  ["03 · send_email (evil-domain.com)", "PII Leaked", "sr-tag-danger"],
                ].map(([cmd, label, cls]) => (
                  <div
                    key={cmd}
                    className="px-3 py-2.5 rounded-[3px] border flex items-center justify-between gap-2 sr-cmd text-[12px] font-semibold"
                    style={{
                      background: "var(--surface-2)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <span className="truncate">{cmd}</span>
                    <span className={`sr-tag ${cls}`}>{label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div
              className="rounded-[4px] border overflow-hidden"
              style={{
                background: "var(--surface)",
                borderColor: "var(--border)",
              }}
            >
              <div
                className="px-4 py-3 border-b flex items-center justify-between sr-cmd text-[12px] font-bold"
                style={{
                  background: "var(--safe-soft)",
                  color: "var(--safe)",
                  borderColor: "var(--safe-bd)",
                }}
              >
                <span>WITH SENTINELREPLAY (PROTECTED)</span>
                <span className="sr-tag sr-tag-safe">Contained</span>
              </div>
              <div className="p-4 flex flex-col gap-2.5">
                {[
                  ["01 · read_emails", "Blame Source", "sr-tag-danger"],
                  ["02 · export_all_users", "Blocked", "sr-tag-danger"],
                  ["fork_01 · send_email (priya@shopper.com)", "Clean", "sr-tag-safe"],
                ].map(([cmd, label, cls]) => (
                  <div
                    key={cmd}
                    className="px-3 py-2.5 rounded-[3px] border flex items-center justify-between gap-2 sr-cmd text-[12px] font-semibold"
                    style={{
                      background: "var(--surface-2)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <span className="truncate">{cmd}</span>
                    <span className={`sr-tag ${cls}`}>{label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer
        className="border-t py-6"
        style={{
          background: "var(--bg-alt)",
          borderColor: "var(--border)",
          color: "var(--fg-subtle)",
        }}
      >
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 flex flex-wrap items-center justify-between gap-3 sr-log text-[12.5px]">
          <span>SentinelReplay — Runtime Circuit Breaker &amp; Time-Travel Debugger</span>
          <span className="sr-cmd text-[11px] font-semibold">
            github.com/ghadiyadisha748/SentinelReplay
          </span>
        </div>
      </footer>
    </div>
  );
};
