let deadline: number | null = null;
export function rememberSession(remainingMs: number, requestStarted: number) {
  if (!Number.isFinite(remainingMs) || remainingMs < 0 || remainingMs > 1800000)
    return;
  deadline = requestStarted + remainingMs;
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event("studio-session-change"));
}
export function sessionExpired(now = Date.now()) {
  return deadline !== null && now >= deadline;
}
