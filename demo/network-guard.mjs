const original = globalThis.fetch;
const localHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
globalThis.fetch = (input, options) => {
  const url = new URL(
    typeof input === "string" || input instanceof URL ? input : input.url,
  );
  if (
    url.hostname === "api.telegram.org" &&
    url.pathname.startsWith("/botDEMO_LOCAL_ONLY/")
  ) {
    const method = url.pathname.split("/").at(-1);
    return original("http://127.0.0.1:8898/bot/" + encodeURIComponent(method), {
      ...options,
      redirect: "error",
    });
  }
  if (!localHosts.has(url.hostname))
    throw Error("External network access is disabled in the local demo.");
  return original(input, { ...options, redirect: "error" });
};
