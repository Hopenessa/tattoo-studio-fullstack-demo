export function createLimiter({ now = Date.now, capacity = 4096 } = {}) {
  const buckets = new Map();
  return (key, max, window = 900000) => {
    const time = now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.until <= time) {
      if (!bucket && buckets.size >= capacity) {
        for (const [id, value] of buckets)
          if (value.until <= time) buckets.delete(id);
        if (buckets.size >= capacity)
          throw Object.assign(
            new Error("The server is busy. Please try again shortly."),
            { status: 503, retryAfter: 5 },
          );
      }
      bucket = { count: 0, until: time + window };
      buckets.set(key, bucket);
    }
    if (++bucket.count > max)
      throw Object.assign(
        new Error("Too many requests. Please try again later."),
        {
          status: 429,
          retryAfter: Math.max(1, Math.ceil((bucket.until - time) / 1000)),
        },
      );
  };
}

export function createTrafficGuard(options) {
  const publicLimit = createLimiter(options);
  const adminLimit = createLimiter(options);
  return (path, ip) => {
    const limit =
      path === "/api/admin" || path.startsWith("/api/admin/")
        ? adminLimit
        : publicLimit;
    limit("global", 1200, 60000);
    limit("http:" + ip, 240, 60000);
    return limit;
  };
}
