import { isIP } from "node:net";

function normalize(value) {
  if (typeof value !== "string") return null;
  if (value.startsWith("::ffff:") && isIP(value.slice(7)) === 4)
    return value.slice(7);
  return isIP(value) ? value : null;
}

export function clientIp(
  req,
  trustLoopback = process.env.TRUST_PROXY_LOOPBACK === "true",
) {
  const peer = normalize(req.socket?.remoteAddress) || "unknown";
  if (trustLoopback && (peer === "127.0.0.1" || peer === "::1"))
    return normalize(req.headers?.["x-real-ip"]) || peer;
  return peer;
}
