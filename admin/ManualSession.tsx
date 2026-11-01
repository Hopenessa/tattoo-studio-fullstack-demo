import { useState } from "react";
import { api } from "./api";
import { studioIso } from "./time";
import { IntervalFields } from "./IntervalFields";
import type { Overview, Request } from "./main";

type Interval = { start: string; end: string; id?: string };
type Preview = {
  signature: string;
  intervals: Interval[];
  removedSlots: Interval[];
};
export function ManualSession({
  data,
  source,
  onClose,
  onCreated,
}: {
  data: Overview;
  source: Request | null;
  onClose: () => void;
  onCreated: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<string[]>([]),
    [custom, setCustom] = useState<Interval[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [method, setMethod] = useState(
      source && ["instagram", "whatsapp", "phone"].includes(source.method)
        ? source.method
        : "instagram",
    ),
    [review, setReview] = useState<{
      preview: Preview;
      payload: Record<string, unknown>;
    } | null>(null);
  const format = (s: Interval) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: data.timezone,
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(s.start)) +
    " – " +
    new Intl.DateTimeFormat("en-US", {
      timeZone: data.timezone,
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(s.end));
  const slots = data.slots.filter((s) => Date.parse(s.end) > Date.now());
  return (
    <section className="panel manual-session" aria-labelledby="manual-title">
      <div className="row">
        <h2 id="manual-title">
          {source
            ? "Create a session from consultation"
            : "Add a session manually"}
        </h2>
        <button type="button" disabled={busy} onClick={onClose}>
          Close
        </button>
      </div>
      <p className="muted">
        Times are in {data.timezone}. Select published availability, add new
        private time, or combine both. Your changes take effect only when you
        save the session.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div hidden={Boolean(review)}>
        <fieldset>
          <legend>Published availability & reserved sessions</legend>
          {!slots.length && (
            <p>No published intervals yet. You can still add time below.</p>
          )}
          {slots.map((s) => {
            const owner = data.requests.find((r) => r.slotIds.includes(s.id));
            return (
              <label className="check" key={s.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(s.id)}
                  disabled={Boolean(owner) && !selected.includes(s.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, s.id]
                        : selected.filter((id) => id !== s.id),
                    )
                  }
                />
                <span>
                  {format(s)}
                  <br />
                  <span className="muted">
                    {owner
                      ? `Reserved · ${owner.name} · ${owner.status}`
                      : "Available"}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
        <details>
          <summary>Add a new time interval</summary>
          <p className="muted">
            This can be outside your published availability. Overlapping
            reserved sessions are blocked. Overlapping free intervals will be
            replaced after review.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setError("");
              const f = new FormData(e.currentTarget);
              try {
                const start = studioIso(
                    `${f.get("date")}T${f.get("startTime")}`,
                    data.timezone,
                  ),
                  end = studioIso(
                    `${f.get("date")}T${f.get("endTime")}`,
                    data.timezone,
                  );
                if (Date.parse(start) <= Date.now() || end <= start)
                  throw new Error("Choose a future start and a later end.");
                if (custom.length + selected.length >= 20)
                  throw new Error("You can select up to 20 intervals.");
                setCustom([...custom, { start, end }]);
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <IntervalFields edit={null} timezone={data.timezone} />
            <button type="submit">Add this time to the draft</button>
          </form>
        </details>
        {custom.map((s, index) => (
          <div className="row slot" key={index}>
            <span>New private time · {format(s)}</span>
            <button
              type="button"
              onClick={() => setCustom(custom.filter((_, i) => i !== index))}
            >
              Remove
            </button>
          </div>
        ))}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            const f = new FormData(e.currentTarget);
            const payload = {
              ...Object.fromEntries(f),
              method,
              slotIds: selected,
              intervals: custom,
              consultationId: source?.id,
            };
            try {
              const preview = await api<Preview>(
                "/admin/manual/preview",
                "POST",
                payload,
              );
              setReview({ preview, payload });
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Client name
            <input
              name="name"
              required
              maxLength={100}
              defaultValue={source?.name}
            />
          </label>
          <label>
            Idea
            <textarea
              name="idea"
              required
              maxLength={3000}
              defaultValue={source?.idea}
            />
          </label>
          <label>
            Placement
            <input
              name="placement"
              required
              maxLength={200}
              defaultValue={source?.placement}
            />
          </label>
          <label>
            Approximate size
            <input
              name="size"
              required
              maxLength={100}
              defaultValue={source?.size}
            />
          </label>
          <label>
            Artwork
            <select name="design" defaultValue={source?.design || "unsure"}>
              <option value="unsure">Would like advice</option>
              <option value="custom">Custom design needed</option>
              <option value="own">Own design / reference</option>
            </select>
          </label>
          <label>
            Contact method
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="instagram">Instagram</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="phone">Phone call</option>
            </select>
          </label>
          <label>
            {method === "instagram"
              ? "Instagram @username"
              : "Phone number with country code"}
            <input
              name="contact"
              required
              maxLength={200}
              defaultValue={
                source && source.method !== "telegram" ? source.contact : ""
              }
              placeholder={
                method === "instagram" ? "@username" : "+1 555 123 4567"
              }
            />
          </label>
          <label>
            Status
            <select name="status" defaultValue="confirmed">
              <option value="confirmed">
                Confirmed · already agreed with client
              </option>
              <option value="pending">Pending confirmation</option>
            </select>
          </label>
          <label>
            Private notes
            <textarea
              name="notes"
              maxLength={4000}
              defaultValue={source?.notes}
            />
          </label>
          <button
            className="primary"
            disabled={busy || (!selected.length && !custom.length)}
          >
            Review session
          </button>
        </form>
      </div>
      {review && (
        <div>
          <h3>Review before saving</h3>
          <p>
            {String(review.payload.name)} · {String(review.payload.status)}
            <br />
            {String(review.payload.method)}: {String(review.payload.contact)}
          </p>
          <p>{String(review.payload.idea)}</p>
          {review.preview.intervals.map((s, i) => (
            <p className="appointment" key={i}>
              {format(s)}
            </p>
          ))}
          {review.preview.removedSlots.length > 0 && (
            <div className="notice" role="alert">
              <strong>
                These free intervals will be removed in full because they
                overlap this new session:
              </strong>
              {review.preview.removedSlots.map((s, i) => (
                <p key={i}>{format(s)}</p>
              ))}
              <p>
                Any unused parts of those free intervals will not remain
                published.
              </p>
            </div>
          )}
          {source && (
            <p>
              The consultation will be closed and linked to this new session.
            </p>
          )}
          <div className="actions">
            <button disabled={busy} onClick={() => setReview(null)}>
              Back to editing
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  const result = await api<{ removedSlots: Interval[] }>(
                    "/admin/manual",
                    "POST",
                    { ...review.payload, signature: review.preview.signature },
                  );
                  await onCreated();
                  if (result.removedSlots.length)
                    alert(
                      "Session created. The following overlapping free intervals were removed:\n" +
                        result.removedSlots.map(format).join("\n"),
                    );
                  onClose();
                } catch (e) {
                  setError((e as Error).message);
                  setReview(null);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Create session
              {review.preview.removedSlots.length
                ? " & replace free intervals"
                : ""}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
