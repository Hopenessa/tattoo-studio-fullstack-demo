import { useState } from "react";
import { api } from "./api";
import { IntervalFields } from "./IntervalFields";
import { studioIso } from "./time";
import type { Request, Overview } from "./main";
type Interval = { start: string; end: string };
type Preview = {
  signature: string;
  intervals: Interval[];
  removedSlots: Interval[];
};
export function SessionIntervals({
  request,
  data,
  onSaved,
  onClose,
}: {
  request: Request;
  data: Overview;
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Interval[]>(
      data.slots
        .filter((s) => request.slotIds.includes(s.id))
        .map(({ start, end }) => ({ start, end })),
    ),
    [selected, setSelected] = useState<string[]>([]),
    [editIndex, setEditIndex] = useState<number | null>(null),
    [preview, setPreview] = useState<Preview | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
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
  const free = data.slots.filter(
    (s) =>
      Date.parse(s.start) > Date.now() &&
      !data.requests.some((r) => r.slotIds.includes(s.id)),
  );
  const payload = { slotIds: selected, intervals: draft };
  return (
    <fieldset>
      <legend>Edit session intervals</legend>
      <p className="muted">
        All times are in {data.timezone}. Change a date, start earlier, extend
        through a break, or add unpublished time. Nothing changes until you
        review and save.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!preview ? (
        <>
          {draft.map((s, i) => (
            <div className="slot" key={i}>
              <strong>{format(s)}</strong>
              <div className="actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditIndex(i)}
                >
                  Edit date / time
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDraft(draft.filter((_, index) => index !== i));
                    setEditIndex(null);
                  }}
                >
                  Remove from session
                </button>
              </div>
            </div>
          ))}
          <p className="muted">
            To merge intervals into one continuous session, extend one interval
            and remove the other intervals from this draft.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditIndex(-1)}
          >
            Add a new interval
          </button>
          {editIndex !== null && (
            <form
              key={editIndex}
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
                  const next = { start, end };
                  setDraft(
                    editIndex < 0
                      ? [...draft, next]
                      : draft.map((s, i) => (i === editIndex ? next : s)),
                  );
                  setEditIndex(null);
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              <IntervalFields
                edit={editIndex < 0 ? null : draft[editIndex]}
                timezone={data.timezone}
              />
              <div className="actions">
                <button type="submit">Use these times in draft</button>
                <button type="button" onClick={() => setEditIndex(null)}>
                  Cancel time edit
                </button>
              </div>
            </form>
          )}
          <h3>Other available intervals</h3>
          {free.length ? (
            free.map((s) => (
              <label className="check" key={s.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(s.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, s.id]
                        : selected.filter((id) => id !== s.id),
                    )
                  }
                />
                {format(s)}
              </label>
            ))
          ) : (
            <p className="muted">
              No published availability. You can still add a new interval above.
            </p>
          )}
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={
                busy ||
                editIndex !== null ||
                (!draft.length && !selected.length)
              }
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  setPreview(
                    await api<Preview>(
                      `/admin/requests/${request.id}/intervals/preview`,
                      "POST",
                      payload,
                    ),
                  );
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Review new session times
            </button>
            <button type="button" disabled={busy} onClick={onClose}>
              Cancel changes
            </button>
          </div>
        </>
      ) : (
        <>
          <h3>New session times</h3>
          {preview.intervals.map((s, i) => (
            <p className="appointment" key={i}>
              {format(s)}
            </p>
          ))}
          <p className="muted">
            The original intervals will be replaced. Any released portions will
            not be published as free time automatically.
          </p>
          {preview.removedSlots.length > 0 && (
            <div className="notice" role="alert">
              <strong>
                Overlapping free intervals will be removed in full:
              </strong>
              {preview.removedSlots.map((s, i) => (
                <p key={i}>{format(s)}</p>
              ))}
            </div>
          )}
          <div className="actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => setPreview(null)}
            >
              Back to editing
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  const result = await api<{ removedSlots: Interval[] }>(
                    `/admin/requests/${request.id}/intervals`,
                    "POST",
                    { ...payload, signature: preview.signature },
                  );
                  await onSaved();
                  if (result.removedSlots.length)
                    alert(
                      "Session times updated. Overlapping free intervals removed:\n" +
                        result.removedSlots.map(format).join("\n"),
                    );
                  onClose();
                } catch (e) {
                  setError((e as Error).message);
                  setPreview(null);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Save session times
            </button>
          </div>
        </>
      )}
    </fieldset>
  );
}
