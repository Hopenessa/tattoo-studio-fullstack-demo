import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { studioInput, studioIso } from "./time";
import "./styles.css";
import { IntervalFields } from "./IntervalFields";
import { api } from "./api";
import { useAdminActivity } from "./useAdminActivity";
import { ManualSession } from "./ManualSession";
import { SessionIntervals } from "./SessionIntervals";
import { Login, Security, type TelegramStatus } from "./Security";

type Slot = { id: string; start: string; end: string };
export type Request = {
  id: string;
  kind: string;
  name: string;
  idea: string;
  placement: string;
  size: string;
  design: string;
  method: string;
  contact: string;
  status: string;
  notes: string;
  created: string;
  closed_at?: string | null;
  slotIds: string[];
};
export type Overview = {
  slots: Slot[];
  requests: Request[];
  timezone: string;
  telegram: TelegramStatus;
};
type Device = {
  id: string;
  name: string;
  agent: string;
  ip: string;
  created: string;
  seen: string;
  current: boolean;
};
const designLabels: Record<string, string> = {
  custom: "Custom design needed",
  own: "Own design / reference",
  unsure: "Would like advice",
};
function contactLink(r: Request) {
  if (r.contact) return undefined;
  if (r.method === "instagram")
    return (
      "https://www.instagram.com/" +
      encodeURIComponent(r.contact.replace(/^@/, "")) +
      "/"
    );
  if (r.method === "whatsapp")
    return "https://wa.me/" + r.contact.replace(/\D/g, "");
  if (r.method === "phone") return "tel:" + r.contact.replace(/[^+\d]/g, "");
  return undefined;
}

function RequestCard({
  request: r,
  data,
  onChange,
  onError,
  onConvert,
}: {
  request: Request;
  data: Overview;
  onChange: () => Promise<void>;
  onError: (s: string) => void;
  onConvert: (request: Request) => void;
}) {
  const [notes, setNotes] = useState(r.notes),
    [busy, setBusy] = useState(false),
    [editing, setEditing] = useState(false);
  const savedNotes = useRef(r.notes);
  useEffect(() => {
    const previous = savedNotes.current;
    setNotes((current) => (current === previous ? r.notes : current));
    savedNotes.current = r.notes;
  }, [r.notes]);
  const format = (s: Slot) =>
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
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(s.end));
  async function update(value: unknown) {
    setBusy(true);
    try {
      await api("/admin/requests/" + r.id, "PATCH", value);
      await onChange();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className={"request " + r.status}>
      <div className="row">
        <h3>{r.name}</h3>
        <span className={"badge " + r.status}>
          {r.status === "completed" && r.kind === "consultation"
            ? "closed"
            : r.status}
        </span>
      </div>
      <p className="muted">
        {r.kind === "session" ? "Studio session" : "Consultation"} · Received{" "}
        {new Date(r.created).toLocaleString()}
      </p>
      {r.slotIds.map((id) => {
        const s = data.slots.find((s) => s.id === id);
        return (
          s && (
            <p className="appointment" key={id}>
              {format(s)}
            </p>
          )
        );
      })}
      <p className="idea">{r.idea}</p>
      {r.kind === "session" && (
        <p>
          {r.placement} · {r.size}
        </p>
      )}
      <p>{designLabels[r.design]}</p>
      <a
        className="contact"
        href={contactLink(r)}
        target={r.method === "phone" ? undefined : "_blank"}
        rel="noreferrer"
      >
        {r.method}: {r.contact} ↗
      </a>
      <label>
        Private notes
        <textarea
          value={notes}
          maxLength={4000}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      <div className="actions">
        {r.kind === "consultation" && r.status === "pending" && (
          <button className="primary" onClick={() => onConvert(r)}>
            Create session
          </button>
        )}
        <button
          disabled={busy || notes === r.notes}
          onClick={() => void update({ notes })}
        >
          Save notes
        </button>
        {r.status === "pending" && r.kind === "session" && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => void update({ status: "confirmed" })}
          >
            Confirm session
          </button>
        )}
        {["pending", "confirmed"].includes(r.status) && (
          <button
            disabled={busy}
            onClick={() => void update({ status: "completed" })}
          >
            {r.kind === "consultation"
              ? "Close consultation"
              : "Mark completed"}
          </button>
        )}
        {r.status !== "cancelled" && r.status !== "completed" && (
          <button
            className="danger"
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  "Cancel this request? Reserved intervals will become available again.",
                )
              )
                void update({ status: "cancelled" });
            }}
          >
            Cancel
          </button>
        )}
        {r.kind === "session" &&
          ["pending", "confirmed"].includes(r.status) && (
            <button
              disabled={busy}
              onClick={() => {
                setEditing(!editing);
              }}
            >
              Move / add intervals
            </button>
          )}
      </div>
      {editing && (
        <SessionIntervals
          request={r}
          data={data}
          onSaved={onChange}
          onClose={() => setEditing(false)}
        />
      )}
    </article>
  );
}

function App() {
  const [data, setData] = useState<Overview | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("schedule"),
    [filter, setFilter] = useState("active"),
    [month, setMonth] = useState("all"),
    [devices, setDevices] = useState<Device[]>([]),
    [edit, setEdit] = useState<Slot | null>(null);
  const [manualOpen, setManualOpen] = useState(false),
    [manualSource, setManualSource] = useState<Request | null>(null);
  const authVersion = useRef(0);
  function signedOut() {
    authVersion.current++;
    setData(null);
    setDevices([]);
    setManualOpen(false);
    setManualSource(null);
    setEdit(null);
    setMonth("all");
  }
  useAdminActivity(Boolean(data), signedOut);
  function openManual(source: Request | null = null) {
    setManualSource(source);
    setManualOpen(true);
    setTab("session");
  }
  async function refresh() {
    const version = authVersion.current;
    try {
      const overview = await api<Overview>("/admin");
      if (version !== authVersion.current) return;
      setData(overview);
      setError("");
    } catch (e) {
      if (version !== authVersion.current) return;
      if ((e as { status: number }).status === 401) signedOut();
      else setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  const signedIn = Boolean(data);
  useEffect(() => {
    if (!signedIn) return;
    const events = new EventSource("/api/admin/events");
    let inFlight = false,
      again = false;
    const update = async () => {
      if (inFlight) {
        again = true;
        return;
      }
      inFlight = true;
      do {
        again = false;
        await refresh();
      } while (again);
      inFlight = false;
    };
    events.addEventListener("change", () => void update());
    events.addEventListener("signed-out", () => {
      events.close();
      signedOut();
    });
    events.onerror = () => void update();
    const fallback = setInterval(() => void update(), 10000);
    const focus = () => void update();
    window.addEventListener("focus", focus);
    return () => {
      events.close();
      clearInterval(fallback);
      window.removeEventListener("focus", focus);
    };
  }, [signedIn]);
  useEffect(() => {
    if (tab === "devices" && data)
      void api<Device[]>("/admin/devices")
        .then(setDevices)
        .catch((e) => setError(e.message));
  }, [tab, data]);
  if (loading)
    return (
      <main className="login">
        <p>Opening studio desk…</p>
      </main>
    );
  if (!data) return <Login onSuccess={refresh} />;
  const occupied = (id: string) =>
    data.requests.find((r) => r.slotIds.includes(id));
  const format = (iso: string) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: data.timezone,
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  const day = (iso: string) => studioInput(iso, data.timezone).slice(0, 10);
  const futureSlots = data.slots.filter((s) => {
    const request = occupied(s.id);
    return (
      Date.parse(s.end) > Date.now() &&
      (!request || ["pending", "confirmed"].includes(request.status))
    );
  });
  const days = [...new Set(futureSlots.map((s) => day(s.start)))];
  const archived = filter === "completed" || filter === "cancelled";
  const matchingRequests = data.requests.filter(
    (r) =>
      r.kind === tab &&
      (filter === "all" ||
        (filter === "active"
          ? ["pending", "confirmed"].includes(r.status)
          : r.status === filter)),
  );
  const closedMonth = (r: Request) =>
    r.closed_at ? day(r.closed_at).slice(0, 7) : "unknown";
  const months = [...new Set(matchingRequests.map(closedMonth))]
    .sort()
    .reverse();
  const monthLabel = (value: string) =>
    value === "unknown"
      ? "Unknown closure date"
      : new Intl.DateTimeFormat("en-US", {
          timeZone: "UTC",
          month: "long",
          year: "numeric",
        }).format(new Date(value + "-01T12:00:00Z"));
  const visibleRequests = matchingRequests.filter(
    (r) => !archived || month === "all" || closedMonth(r) === month,
  );

  return (
    <>
      <div className="notice">
        LOCAL DEMO — fictional data. Approve actions in the{" "}
        <a href="http://127.0.0.1:8898" target="_blank" rel="noreferrer">
          Telegram simulator
        </a>
        .
      </div>
      <header>
        <div>
          <div className="eyebrow">DEMO TATTOO STUDIO</div>
          <h1>Studio desk</h1>
        </div>
        <button
          onClick={() => void run(() => api("/admin/logout", "POST", {}))}
        >
          Sign out
        </button>
      </header>
      <main>
        <div className="notice">
          {data.telegram.paired
            ? "Telegram approval is enabled. Bot actions and reminders work while the API server is running."
            : "Telegram is not paired yet. Open Telegram & security to connect your account."}
        </div>
        <nav aria-label="Administration">
          {[
            ["schedule", "Schedule"],
            ["session", "Sessions"],
            ["consultation", "Consultations"],
            ["devices", "Devices"],
            ["security", "Telegram & security"],
          ].map(([id, title]) => (
            <button
              key={id}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => {
                setTab(id);
                setMonth("all");
              }}
            >
              {title}
              {id === "session" || id === "consultation"
                ? ` (${data.requests.filter((r) => r.kind === id && ["pending", "confirmed"].includes(r.status)).length})`
                : ""}
            </button>
          ))}
        </nav>
        <div className="row">
          <p className="muted">
            Appointment timezone:{" "}
            {data.timezone === "America/Detroit"
              ? "Eastern Time (EST / EDT) · America/Detroit"
              : data.timezone}
          </p>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {tab === "security" && (
          <Security status={data.telegram} onChange={refresh} />
        )}
        {tab === "session" && manualOpen && (
          <ManualSession
            data={data}
            source={manualSource}
            onClose={() => setManualOpen(false)}
            onCreated={async () => {
              setFilter("active");
              await refresh();
            }}
          />
        )}
        {tab === "schedule" && (
          <div className="schedule-layout">
            <section className="panel">
              <h2>{edit ? "Edit interval" : "Open a new interval"}</h2>
              <form
                key={edit?.id || "new"}
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  const node = event.currentTarget;
                  void run(async () => {
                    const start = studioIso(
                        String(form.get("date")) +
                          "T" +
                          String(form.get("startTime")),
                        data.timezone,
                      ),
                      end = studioIso(
                        String(form.get("date")) +
                          "T" +
                          String(form.get("endTime")),
                        data.timezone,
                      );
                    await api("/admin/slots", "POST", {
                      id: edit?.id,
                      start,
                      end,
                    });
                    setEdit(null);
                    node.reset();
                  });
                }}
              >
                <IntervalFields edit={edit} timezone={data.timezone} />
                <button className="primary" disabled={busy}>
                  {edit ? "Save interval" : "Add interval"}
                </button>
                {edit && (
                  <button type="button" onClick={() => setEdit(null)}>
                    Cancel edit
                  </button>
                )}
              </form>
              <p className="muted">
                Reserved intervals are protected. Use “Move / add intervals” on
                a session to change its reserved time.
              </p>
            </section>
            <section>
              <h2>Upcoming availability</h2>
              {!days.length && (
                <div className="empty">
                  No upcoming intervals yet. Add your first available time.
                </div>
              )}
              <div className="days">
                {days.map((d) => (
                  <article className="day" key={d}>
                    <h3>
                      {new Intl.DateTimeFormat("en-US", {
                        timeZone: data.timezone,
                        weekday: "long",
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      }).format(
                        new Date(
                          futureSlots.find((s) => day(s.start) === d)!.start,
                        ),
                      )}
                    </h3>
                    {futureSlots
                      .filter((s) => day(s.start) === d)
                      .map((s) => {
                        const r = occupied(s.id);
                        return (
                          <div
                            key={s.id}
                            className={"slot " + (r?.status || "free")}
                          >
                            <strong>
                              {format(s.start)} – {format(s.end)}
                            </strong>
                            <span>
                              {r ? `${r.name} · ${r.status}` : "Available"}
                            </span>
                            {r ? (
                              <button
                                onClick={() => {
                                  setTab("session");
                                  setFilter("all");
                                }}
                              >
                                View sessions
                              </button>
                            ) : (
                              <div className="actions">
                                <button
                                  disabled={busy}
                                  onClick={() => setEdit(s)}
                                >
                                  Edit
                                </button>
                                <button
                                  disabled={busy}
                                  onClick={() => {
                                    if (confirm("Remove this free interval?"))
                                      void run(() =>
                                        api(
                                          "/admin/slots/" + s.id,
                                          "DELETE",
                                          {},
                                        ),
                                      );
                                  }}
                                >
                                  Remove
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </article>
                ))}
              </div>
            </section>
          </div>
        )}
        {["session", "consultation"].includes(tab) && (
          <section>
            <div className="row">
              <h2>
                {tab === "session"
                  ? "Session requests"
                  : "Consultation requests"}
              </h2>
              {tab === "session" && (
                <button className="primary" onClick={() => openManual()}>
                  Add session
                </button>
              )}
              <label className="filter">
                Show
                <select
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value);
                    setMonth("all");
                  }}
                >
                  <option value="active">Active</option>
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="completed">Completed / closed</option>
                  <option value="all">All</option>
                </select>
              </label>
            </div>
            {archived && (
              <label className="filter">
                {filter === "cancelled"
                  ? "Cancellation month"
                  : "Completion / closure month"}
                <select
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                >
                  <option value="all">
                    All months ({matchingRequests.length})
                  </option>
                  {[
                    ...new Set([
                      ...months,
                      ...(month !== "all" ? [month] : []),
                    ]),
                  ]
                    .sort()
                    .reverse()
                    .map((value) => (
                      <option key={value} value={value}>
                        {monthLabel(value)} (
                        {
                          matchingRequests.filter(
                            (r) => closedMonth(r) === value,
                          ).length
                        }
                        )
                      </option>
                    ))}
                </select>
              </label>
            )}
            <div className="requests">
              {visibleRequests.map((r) => (
                <RequestCard
                  key={r.id}
                  request={r}
                  data={data}
                  onChange={refresh}
                  onError={setError}
                  onConvert={openManual}
                />
              ))}
            </div>
            {!visibleRequests.length && (
              <p className="empty">No requests in this view.</p>
            )}
          </section>
        )}
        {tab === "devices" && (
          <section>
            <h2>Signed-in browsers</h2>
            <p className="muted">
              IP addresses describe a connection, not a unique physical device.
              Names are yours to edit. Activity times below use this browser’s
              timezone.
            </p>
            <div className="requests">
              {devices.map((device) => (
                <article className="panel" key={device.id}>
                  <h3>
                    {device.name} {device.current && "· This browser"}
                  </h3>
                  <p className="device-agent">{device.agent}</p>
                  <p>IP: {device.ip}</p>
                  <p className="muted">
                    First login: {new Date(device.created).toLocaleString()}
                    <br />
                    Last active: {new Date(device.seen).toLocaleString()}
                  </p>
                  <form
                    className="actions"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const fields = new FormData(e.currentTarget);
                      void run(() =>
                        api("/admin/devices/" + device.id, "PATCH", {
                          name: fields.get("name"),
                        }),
                      );
                    }}
                  >
                    <input
                      aria-label="Device name"
                      name="name"
                      defaultValue={device.name}
                      maxLength={100}
                      required
                    />
                    <button disabled={busy}>Rename</button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (confirm("Sign out this browser?"))
                          void run(() =>
                            api("/admin/devices/" + device.id, "DELETE", {}),
                          );
                      }}
                    >
                      Revoke access
                    </button>
                  </form>
                </article>
              ))}
            </div>
          </section>
        )}
      </main>
      <footer>Demo Artist · Private studio workspace</footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
