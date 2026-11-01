import { useEffect, useState } from "react";
import { api } from "./api";

export type TelegramStatus = {
  configured: boolean;
  connected: boolean;
  paired: boolean;
  username?: string;
  lastError?: string;
  ownerName?: string;
  pendingNotifications?: number;
};
type Challenge = {
  challengeId: string;
  challengeSecret: string;
  code: string;
  expires: number;
};

export function Login({ onSuccess }: { onSuccess: () => Promise<void> }) {
  const [pending, setPending] = useState<Challenge | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (!pending) return;
    let active = true,
      inFlight = false;
    async function poll() {
      if (inFlight) return;
      inFlight = true;
      try {
        const result = await api<{ status: string }>(
          "/admin/login/claim",
          "POST",
          pending,
        );
        if (!active) return;
        if (result.status === "approved") {
          setPending(null);
          await onSuccess();
        }
        if (result.status === "denied") {
          setPending(null);
          setError("Sign-in was declined in Telegram.");
        }
      } catch (e) {
        if (active) {
          setPending(null);
          setError((e as Error).message);
        }
      } finally {
        inFlight = false;
      }
    }
    const timer = setInterval(() => void poll(), 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [pending]);
  return (
    <main className="login">
      <div className="eyebrow">DEMO TATTOO STUDIO</div>
      <h1>Studio desk</h1>
      <p className="muted">Private appointment management</p>
      {pending ? (
        <section className="panel">
          <h2>Check Telegram</h2>
          <p>Approve the sign-in request with this matching code:</p>
          <p className="approval-code">{pending.code}</p>
          <p className="muted">
            Expires at {new Date(pending.expires).toLocaleTimeString()}. This
            browser will open automatically after approval.
          </p>
          <button
            onClick={() => {
              void api("/admin/login/cancel", "POST", pending).catch(() => {});
              setPending(null);
            }}
          >
            Cancel sign-in
          </button>
        </section>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            const form = new FormData(e.currentTarget);
            try {
              const result = await api<Challenge & { pending?: boolean }>(
                "/admin/login",
                "POST",
                Object.fromEntries(form),
              );
              if (result.pending) setPending(result);
              else await onSuccess();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Username
            <input
              name="username"
              autoComplete="username"
              required
              defaultValue="demo"
              maxLength={100}
            />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={1000}
            />
          </label>
          <details>
            <summary>Cannot access Telegram?</summary>
            <label>
              One-time recovery code
              <input name="recoveryCode" autoComplete="off" maxLength={100} />
            </label>
            <p className="muted">
              Use a previously saved recovery code with your password.
            </p>
          </details>
          <button className="primary" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="notice">
        Once Telegram is paired, every new browser sign-in requires your
        approval in the bot. You are signed out after 30 minutes of inactivity.
      </p>
    </main>
  );
}

export function Security({
  status,
  onChange,
}: {
  status: TelegramStatus;
  onChange: () => Promise<void>;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [pair, setPair] = useState<{ url: string; expires: number } | null>(null),
    [operation, setOperation] = useState("password"),
    [challenge, setChallenge] = useState<Challenge | null>(null),
    [approval, setApproval] = useState(""),
    [codes, setCodes] = useState<string[]>([]),
    [remaining, setRemaining] = useState<number | null>(null);
  useEffect(() => {
    void api<{ recoveryCodesRemaining: number }>("/admin/security")
      .then((r) => setRemaining(r.recoveryCodesRemaining))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!challenge || approval !== "pending") return;
    let active = true,
      inFlight = false;
    const timer = setInterval(async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const result = await api<{ status: string }>(
          "/admin/security/approval",
          "POST",
          { ...challenge, kind: operation },
        );
        if (active) setApproval(result.status);
      } catch (e) {
        if (active) {
          setApproval("expired");
          setError((e as Error).message);
        }
      } finally {
        inFlight = false;
      }
    }, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [challenge, approval, operation]);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h2>Telegram & security</h2>
      <div className="requests">
        <div className="panel">
          <h3>Studio bot</h3>
          <p>
            {status.configured
              ? status.connected
                ? "Connected"
                : "Connection is unavailable"
              : "Bot token is not configured"}
            {status.username && ` · @${status.username}`}
          </p>
          <p>
            {status.paired
              ? `Paired with ${status.ownerName || "the studio owner"}`
              : "Not paired with an owner yet"}
          </p>
          {status.lastError && <p className="error">{status.lastError}</p>}
          {status.paired && (
            <>
              <p className="muted">
                Notifications waiting: {status.pendingNotifications || 0}. The
                bot works while this API server is running.
              </p>
              <p>
                Use /menu, /consultations, /today, /week and /security in
                Telegram.
              </p>
            </>
          )}
          {!status.paired && (
            <>
              <p className="muted">
                Create a one-time link and open it from your own Telegram
                account. Pairing signs out existing browser sessions and enables
                Telegram approval.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void run(async () =>
                    setPair(
                      await api("/admin/security/pair", "POST", {
                        password: f.get("password"),
                      }),
                    ),
                  );
                }}
              >
                <label>
                  Current admin password
                  <input
                    name="password"
                    type="password"
                    required
                    autoComplete="current-password"
                  />
                </label>
                <button
                  className="primary"
                  disabled={busy || !status.connected}
                >
                  Create pairing link
                </button>
              </form>
              {pair && (
                <p>
                  <a
                    className="contact"
                    href={pair.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open Telegram and press Start ↗
                  </a>
                  <br />
                  <span className="muted">
                    Link expires at{" "}
                    {new Date(pair.expires).toLocaleTimeString()}. Do not share
                    it.
                  </span>
                </p>
              )}
            </>
          )}
        </div>
        <div className="panel">
          <h3>Password & recovery</h3>
          <p className="muted">
            Changing the password requires your current password and
            confirmation in Telegram. All browser sessions are signed out
            afterwards.
          </p>
          <p>Unused recovery codes: {remaining ?? "…"}</p>
          {!challenge && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                void run(async () => {
                  const result = await api<Challenge>(
                    "/admin/security/start",
                    "POST",
                    { kind: operation, password: form.get("password") },
                  );
                  setChallenge(result);
                  setApproval("pending");
                  setCodes([]);
                });
              }}
            >
              <label>
                Operation
                <select
                  value={operation}
                  onChange={(e) => setOperation(e.target.value)}
                >
                  <option value="password">Change admin password</option>
                  <option value="recovery">Generate new recovery codes</option>
                </select>
              </label>
              <label>
                Current password
                <input
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                />
              </label>
              <button disabled={busy || !status.paired} className="primary">
                Request Telegram approval
              </button>
            </form>
          )}
          {challenge && approval === "pending" && (
            <div role="status">
              <p>Approve this operation in Telegram. Matching code:</p>
              <p className="approval-code">{challenge.code}</p>
              <p className="muted">Valid for 5 minutes.</p>
            </div>
          )}
          {challenge &&
            approval === "approved" &&
            (operation === "password" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  void run(async () => {
                    if (form.get("password") !== form.get("repeat"))
                      throw new Error("The passwords do not match.");
                    await api("/admin/security/password", "POST", {
                      ...challenge,
                      password: form.get("password"),
                    });
                    await onChange();
                  });
                }}
              >
                <label>
                  New password
                  <input
                    name="password"
                    type="password"
                    minLength={12}
                    maxLength={256}
                    autoComplete="new-password"
                    required
                  />
                </label>
                <label>
                  Repeat new password
                  <input
                    name="repeat"
                    type="password"
                    minLength={12}
                    maxLength={256}
                    autoComplete="new-password"
                    required
                  />
                </label>
                <button disabled={busy} className="primary">
                  Save password & sign out all browsers
                </button>
              </form>
            ) : (
              <button
                disabled={busy}
                className="primary"
                onClick={() =>
                  void run(async () => {
                    const result = await api<{ codes: string[] }>(
                      "/admin/security/recovery",
                      "POST",
                      challenge,
                    );
                    setCodes(result.codes);
                    setRemaining(result.codes.length);
                    setChallenge(null);
                    setApproval("");
                  })
                }
              >
                Generate and show recovery codes once
              </button>
            ))}
          {challenge && ["denied", "expired"].includes(approval) && (
            <p role="status">Approval was declined or expired.</p>
          )}
          {challenge && (
            <button
              disabled={busy}
              onClick={() => {
                setChallenge(null);
                setApproval("");
              }}
            >
              Start again
            </button>
          )}
          {codes.length > 0 && (
            <div>
              <p>
                Save these codes offline now. Each code works once, together
                with your password. Previous codes have been replaced. Leaving
                this page hides this list.
              </p>
              <pre className="recovery-codes">{codes.join("\n")}</pre>
              <button onClick={() => setCodes([])}>
                I have saved the codes
              </button>
            </div>
          )}
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
