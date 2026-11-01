export function studioInput(iso: string, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (key: string) => parts.find((p) => p.type === key)!.value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
export function studioIso(input: string, timezone: string) {
  const naive = Date.parse(input + "Z");
  if (!Number.isFinite(naive)) throw new Error("Choose a date and time.");
  let result = naive;
  for (let i = 0; i < 4; i++) {
    const displayed = Date.parse(
      studioInput(new Date(result).toISOString(), timezone) + "Z",
    );
    result += naive - displayed;
  }
  const iso = new Date(result).toISOString();
  if (studioInput(iso, timezone) !== input)
    throw new Error(
      "This local time does not exist because of a daylight-saving change. Choose another time.",
    );
  if (
    [-3600000, 3600000].some(
      (delta) =>
        studioInput(new Date(result + delta).toISOString(), timezone) === input,
    )
  )
    throw new Error(
      "This time occurs twice during a daylight-saving change. Choose a time outside that transition.",
    );
  return iso;
}
