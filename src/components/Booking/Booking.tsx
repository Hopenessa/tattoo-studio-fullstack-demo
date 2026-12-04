import { useEffect, useRef, useState } from "react";
import { Verification } from "./Verification";
import { BookingDialog } from "./Booking.styles";

type Slot = { id: string; start: string; end: string };
const apiBase = import.meta.env?.VITE_API_BASE || "";

export function Booking({
  open,
  initialKind,
  onClose,
}: {
  open: boolean;
  initialKind: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const availabilityEpoch = useRef(0);
  const [kind, setKind] = useState("consultation");
  const [method, setMethod] = useState("instagram");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [timezone, setTimezone] = useState("America/Detroit");
  const [day, setDay] = useState("");
  const [slotId, setSlotId] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [scheduleError, setScheduleError] = useState("");
  const [done, setDone] = useState(false);
  const [verificationToken, setVerificationToken] = useState("");
  const [verificationAttempt, setVerificationAttempt] = useState(0);
  const dayKey = (date: string) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(date));
  async function loadSlots(signal?: AbortSignal, quiet = false) {
    const epoch = availabilityEpoch.current;
    if (!quiet) setLoading(true);
    try {
      const response = await fetch(`${apiBase}/api/availability`, { signal });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (signal?.aborted || epoch !== availabilityEpoch.current) return;
      setSlots(data.slots);
      setTimezone(data.timezone);
      setScheduleError("");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setScheduleError(
          "The schedule is temporarily unavailable. Please try again shortly.",
        );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.showModal();
    setDone(false);
    setVerificationToken("");
    setKind(initialKind);
    setError("");
    setSlotId("");
    setDay("");
    const controller = new AbortController();
    setLoading(true);
    const events = new EventSource(`${apiBase}/api/events`);
    events.addEventListener("availability", (event) => {
      const data = JSON.parse((event as MessageEvent).data);
      availabilityEpoch.current++;
      setSlots(data.slots);
      setTimezone(data.timezone);
      setScheduleError("");
      setLoading(false);
    });
    events.onerror = () => void loadSlots(controller.signal, true);
    const fallback = setInterval(
      () => void loadSlots(controller.signal, true),
      10000,
    );
    const focus = () => void loadSlots(controller.signal, true);
    window.addEventListener("focus", focus);
    return () => {
      controller.abort();
      events.close();
      clearInterval(fallback);
      window.removeEventListener("focus", focus);
      dialog.current?.close();
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open, initialKind]);
  useEffect(() => {
    if (!open || loading || done) return;
    if (slotId && !slots.some((s) => s.id === slotId)) {
      setSlotId("");
      setError(
        "Your selected time is no longer available. Please choose another interval.",
      );
    }
    if (day && !slots.some((s) => dayKey(s.start) === day)) setDay("");
  }, [slots, timezone, open, loading, done, slotId, day]);
  const days = [...new Set(slots.map((s) => dayKey(s.start)))];
  const formatTime = (date: string) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(date));
  return (
    <BookingDialog
      ref={dialog}
      aria-labelledby="booking-title"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const r = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          )
            onClose();
        }
      }}
    >
      <div className="booking-heading">
        <h2 id="booking-title">Plan your tattoo</h2>
        <button
          className="close"
          type="button"
          onClick={onClose}
          aria-label="Close booking form"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
      {done ? (
        <div className="success" role="status">
          <h3>Thank you, your request is received.</h3>
          <p>
            {kind === "session"
              ? "Your time is reserved while we discuss the details. Your session is confirmed only after you hear from Demo Artist."
              : "Demo Artist will contact you to discuss your idea. A consultation does not reserve a session."}
          </p>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      ) : (
        <>
          <p className="intro">
            Choose a consultation or request a session to try the booking
            process. No real appointments or messages are created.
          </p>
          <div className="choices" role="group" aria-label="Request type">
            {[
              ["consultation", "Ask for a consultation"],
              ["session", "Request a session"],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={kind === value}
                onClick={() => {
                  setKind(value);
                  setError("");
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (busy) return;
              if (!verificationToken) {
                setError(
                  "Please complete the verification before sending your request.",
                );
                return;
              }
              setBusy(true);
              setError("");
              const form = new FormData(event.currentTarget);
              try {
                const response = await fetch(`${apiBase}/api/requests`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    ...Object.fromEntries(form),
                    verificationToken,
                    kind,
                    method,
                    slotId,
                    placement: form.get("placement") || "",
                    size: form.get("size") || "",
                  }),
                });
                const data = await response.json();
                if (!response.ok) {
                  if (response.status === 409) {
                    setSlotId("");
                    void loadSlots();
                  }
                  throw new Error(data.error);
                }
                setDone(true);
              } catch (error) {
                setError(
                  error instanceof Error && error.message !== "Failed to fetch"
                    ? error.message
                    : "We could not send your request. Please try again.",
                );
              } finally {
                setVerificationToken("");
                setVerificationAttempt((value) => value + 1);
                setBusy(false);
              }
            }}
          >
            {kind === "session" && (
              <>
                <p className="notice">
                  All appointment times are in {timezone.replaceAll("_", " ")}.
                  Final confirmation follows a conversation with Demo Artist.
                </p>
                {loading ? (
                  <p role="status">Loading available times…</p>
                ) : scheduleError ? (
                  <div>
                    <p className="error" role="alert">
                      {scheduleError}
                    </p>
                    <button type="button" onClick={() => void loadSlots()}>
                      Try again
                    </button>
                  </div>
                ) : !slots.length ? (
                  <p role="status">
                    No sessions are currently available. You can request a
                    consultation instead.
                  </p>
                ) : (
                  <div className="pair">
                    <label>
                      Available day
                      <select
                        required
                        value={day}
                        onChange={(e) => {
                          setDay(e.target.value);
                          setSlotId("");
                        }}
                      >
                        <option value="">Choose a day</option>
                        {days.map((d) => (
                          <option key={d} value={d}>
                            {new Intl.DateTimeFormat("en-US", {
                              timeZone: timezone,
                              weekday: "short",
                              month: "long",
                              day: "numeric",
                              year: "numeric",
                            }).format(
                              new Date(
                                slots.find((s) => dayKey(s.start) === d)!.start,
                              ),
                            )}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Available time
                      <select
                        required
                        value={slotId}
                        disabled={!day}
                        onChange={(e) => setSlotId(e.target.value)}
                      >
                        <option value="">Choose a time</option>
                        {slots
                          .filter((s) => dayKey(s.start) === day)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {formatTime(s.start)} – {formatTime(s.end)}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>
                )}
              </>
            )}
            <label>
              Your name
              <input
                name="name"
                autoComplete="name"
                required
                maxLength={100}
                placeholder="How should we address you?"
              />
            </label>
            <label>
              {kind === "session"
                ? "Tell us about your idea"
                : "What would you like to discuss?"}
              <textarea name="idea" required maxLength={3000} />
            </label>
            {kind === "session" && (
              <div className="pair">
                <label>
                  Placement
                  <input
                    name="placement"
                    required
                    maxLength={200}
                    placeholder="For example, forearm"
                  />
                </label>
                <label>
                  Approximate size
                  <input
                    name="size"
                    required
                    maxLength={100}
                    placeholder="For example, 10 × 15 cm"
                  />
                </label>
              </div>
            )}
            <label>
              Artwork
              <select name="design" defaultValue="unsure">
                <option value="unsure">I would like advice</option>
                <option value="custom">I need a custom design</option>
                <option value="own">I already have a design / reference</option>
              </select>
            </label>
            <div className="pair">
              <label>
                How should we contact you?
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                >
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
                  key={method}
                  name="contact"
                  required
                  maxLength={200}
                  type="text"
                  inputMode={method === "instagram" ? "text" : "tel"}
                  placeholder={
                    method === "instagram"
                      ? "@your_username"
                      : "+1 555 123 4567"
                  }
                  pattern={
                    method === "instagram"
                      ? "@[A-Za-z0-9_.]{1,30}"
                      : "\\+?[0-9\\s\\(\\)\\-]{7,30}"
                  }
                />
              </label>
            </div>
            <p className="notice">
              Demo Artist uses your details to discuss your request and arrange
              your appointment, including through local demo notifications in
              the Telegram simulator. Read our{" "}
              <a
                href={`${import.meta.env.BASE_URL}privacy/`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Privacy Notice (opens in a new tab)"
              >
                Privacy Notice
              </a>
              . Please do not include medical information, ID documents or
              payment details.
            </p>
            {open && (
              <Verification
                key={verificationAttempt}
                apiBase={apiBase}
                onToken={setVerificationToken}
              />
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={
                busy ||
                !verificationToken ||
                (kind === "session" && (!slotId || loading || !!scheduleError))
              }
            >
              {busy
                ? "Sending…"
                : kind === "session"
                  ? "Request this session"
                  : "Request a consultation"}
            </button>
          </form>
        </>
      )}
    </BookingDialog>
  );
}
