import { studioInput } from "./time";

const times = Array.from(
  { length: 48 },
  (_, index) =>
    `${String(Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`,
);

export function IntervalFields({
  edit,
  timezone,
}: {
  edit: { start: string; end: string } | null;
  timezone: string;
}) {
  const today = studioInput(new Date().toISOString(), timezone).slice(0, 10);
  return (
    <>
      <p className="muted">
        Studio local time · 24-hour clock · 30-minute steps
      </p>
      <label>
        Date
        <input
          type="date"
          name="date"
          required
          defaultValue={
            edit ? studioInput(edit.start, timezone).slice(0, 10) : today
          }
        />
      </label>
      {(["start", "end"] as const).map((name) => {
        const value = edit
          ? studioInput(edit[name], timezone)
          : `${today}T${name === "start" ? "12:00" : "13:00"}`;
        const time = value.split("T")[1];
        return (
          <div key={name}>
            <label>
              {name === "start" ? "Start time" : "End time"}
              <select name={`${name}Time`} required defaultValue={time}>
                {!times.includes(time) && (
                  <option value={time}>{time} (existing time)</option>
                )}
                {times.map((time) => (
                  <option key={time} value={time}>
                    {time === "12:00"
                      ? "12:00 · noon"
                      : time === "00:00"
                        ? "00:00 · midnight"
                        : time}
                  </option>
                ))}
              </select>
            </label>
          </div>
        );
      })}
    </>
  );
}
