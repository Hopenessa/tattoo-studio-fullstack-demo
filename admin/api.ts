import { rememberSession } from "./sessionExpiry";

let requestSequence = 0;
let lastSessionResponse = 0;
export async function api<T = unknown>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  const requestId = ++requestSequence;
  const started = Date.now();
  const response = await fetch("/api" + path, {
    method,
    headers: method === "GET" ? {} : { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  }).catch(() => {
    throw new Error(
      "Cannot reach the studio server. Please try again shortly.",
    );
  });
  const remaining = response.headers.get("X-Session-Remaining-Ms");
  if (
    requestId >= lastSessionResponse &&
    (remaining !== null || response.status === 401)
  ) {
    lastSessionResponse = requestId;
    rememberSession(response.status === 401 ? 0 : Number(remaining), started);
  }
  if ([502, 503, 504].includes(response.status))
    throw Object.assign(
      new Error(
        "The studio server is temporarily unavailable. Please try again shortly.",
      ),
      { status: response.status },
    );
  const result = await response.json().catch(() => {
    throw new Error(
      "The studio server returned an unexpected response. Please try again shortly.",
    );
  });
  if (!response.ok)
    throw Object.assign(new Error(result.error || "Request failed."), {
      status: response.status,
    });
  return result;
}
