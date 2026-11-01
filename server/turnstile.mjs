const unavailable = () =>
  Object.assign(
    new Error(
      "Verification is temporarily unavailable. Please try again shortly.",
    ),
    { status: 503 },
  );

export function createTurnstile({
  secret = process.env.TURNSTILE_SECRET_KEY,
  sitekey = process.env.TURNSTILE_SITE_KEY,
  hostnames = process.env.TURNSTILE_HOSTNAMES || "",
  production = process.env.NODE_ENV === "production",
  call = fetch,
} = {}) {
  const allowed = new Set(
    hostnames
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  const configured = () =>
    Boolean(secret && sitekey && allowed.size) &&
    !(production && (/^[123]x0/.test(secret) || /^[123]x0/.test(sitekey)));
  let inFlight = 0;
  return {
    config() {
      if (!configured()) throw unavailable();
      return { sitekey };
    },
    async verify(token) {
      if (!configured()) throw unavailable();
      if (typeof token !== "string" || !token.trim() || token.length > 2048)
        throw Object.assign(
          new Error("Please complete the verification and try again."),
          { status: 400 },
        );
      if (inFlight >= 8) throw unavailable();
      inFlight++;
      try {
        let result;
        try {
          const response = await call(
            "https://challenges.cloudflare.com/turnstile/v0/siteverify",
            {
              method: "POST",
              headers: { "Content-Type": "application/x-www-form-urlencoded" },
              body: new URLSearchParams({ secret, response: token }),
              signal: AbortSignal.timeout(5000),
            },
          );
          if (!response.ok) throw unavailable();
          result = await response.json();
          if (!result || typeof result !== "object") throw unavailable();
        } catch {
          throw unavailable();
        }
        if (
          result.success !== true ||
          result.action !== "booking" ||
          !allowed.has(result.hostname)
        )
          throw Object.assign(
            new Error("Verification failed or expired. Please verify again."),
            { status: 400 },
          );
      } finally {
        inFlight--;
      }
    },
  };
}
