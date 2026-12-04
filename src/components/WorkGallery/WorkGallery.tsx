import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { works, type Work } from "../../data/portfolio";
import { Container, Eyebrow, Title } from "../Shared";
import { Section } from "./WorkGallery.styles";

function Arrow({ direction }: { direction: -1 | 1 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={direction < 0 ? "m14 6-6 6 6 6" : "m10 6 6 6-6 6"} />
    </svg>
  );
}

export function WorkGallery() {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const photo = useRef<HTMLImageElement>(null);
  const origin = useRef<{ index: number; button: HTMLButtonElement } | null>(
    null,
  );
  const motion = useRef<Animation | null>(null);
  const overflow = useRef("");
  const closing = useRef(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [index, setIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const selected = works[index];

  useEffect(
    () => () => {
      motion.current?.cancel();
      if (origin.current) document.body.style.overflow = overflow.current;
    },
    [],
  );

  function transitionPhoto(reverse: boolean, source: HTMLButtonElement) {
    const target = photo.current;
    if (
      !target ||
      !source.isConnected ||
      typeof target.animate !== "function" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    motion.current?.cancel();
    const from = source.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    if (
      !to.width ||
      !to.height ||
      !from.width ||
      !from.height ||
      from.bottom < 0 ||
      from.top > window.innerHeight
    )
      return;
    const scale = Math.min(from.width / to.width, from.height / to.height);
    const x = from.left + from.width / 2 - to.left - to.width / 2;
    const y = from.top + from.height / 2 - to.top - to.height / 2;
    const thumbnail = {
      transform: `translate(${x}px, ${y}px) scale(${scale})`,
      opacity: 0.6,
    };
    const full = { transform: "none", opacity: 1 };
    const animation = target.animate(
      reverse ? [full, thumbnail] : [thumbnail, full],
      {
        duration: reverse ? 200 : 290,
        easing: "cubic-bezier(.22, 1, .36, 1)",
        fill: reverse ? "forwards" : "none",
      },
    );
    motion.current = animation;
    return animation;
  }

  function show(work: Work, button: HTMLButtonElement) {
    const currentDialog = dialog.current;
    if (!currentDialog || currentDialog.open) return;
    const next = works.indexOf(work);
    origin.current = { index: next, button };
    overflow.current = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    flushSync(() => {
      setIndex(next);
      setZoomed(false);
    });
    currentDialog.showModal();
    closeButton.current?.focus({ preventScroll: true });
    transitionPhoto(false, button);
  }

  async function close() {
    const currentDialog = dialog.current;
    if (!currentDialog?.open || closing.current) return;
    closing.current = true;
    const source = origin.current;
    if (!zoomed && source?.index === index) {
      const animation = transitionPhoto(true, source.button);
      if (animation) await animation.finished.catch(() => undefined);
    }
    currentDialog.close();
  }

  function restore() {
    motion.current?.cancel();
    motion.current = null;
    closing.current = false;
    touch.current = null;
    document.body.style.overflow = overflow.current;
    origin.current?.button.focus({ preventScroll: true });
    origin.current = null;
  }

  function changeArtwork(direction: -1 | 1) {
    if (closing.current) return;
    motion.current?.cancel();
    setZoomed(false);
    setIndex(
      (previous) => (previous + direction + works.length) % works.length,
    );
  }

  function card(work: Work, featured = false) {
    return (
      <article className={featured ? "card featured" : "card"} key={work.id}>
        <button
          className="image"
          type="button"
          onClick={(event) => show(work, event.currentTarget)}
          aria-label={"View " + work.title}
          aria-haspopup="dialog"
        >
          <img
            src={work.image}
            alt={work.alt}
            loading="lazy"
            decoding="async"
          />
        </button>
        <div className="card-caption">
          <h3>{work.title}</h3>
          <p>{work.category}</p>
        </div>
      </article>
    );
  }

  return (
    <Section id="work" aria-labelledby="gallery-title">
      <Container>
        <Eyebrow>01 / Selected tattoos</Eyebrow>
        <Title id="gallery-title">Drawn with intention</Title>
        <div className="selection">
          {card(works[0], true)}
          <div className="side-works">
            {works.slice(1, 3).map((work) => card(work))}
          </div>
        </div>
        <div className="gallery-actions">
          <button
            type="button"
            className="view-all"
            aria-expanded={expanded}
            aria-controls="all-tattoos"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded
              ? "Show fewer tattoos"
              : `View all ${works.length} tattoos`}
            <span aria-hidden="true">{expanded ? "−" : "+"}</span>
          </button>
        </div>
        <div id="all-tattoos" className="archive" hidden={!expanded}>
          {expanded && works.slice(3).map((work) => card(work))}
        </div>
        <dialog
          ref={dialog}
          aria-label="Tattoo gallery"
          onClose={restore}
          onCancel={(event) => {
            event.preventDefault();
            void close();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) void close();
          }}
          onKeyDown={(event) => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            if (
              zoomed &&
              (event.target as HTMLElement).closest(".artwork-stage")
            )
              return;
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              changeArtwork(event.key === "ArrowLeft" ? -1 : 1);
            }
          }}
        >
          <div className="viewer-shell">
            <div className="viewer-top">
              <span className="viewer-label">Selected tattoos</span>
              <div className="viewer-nav">
                <button
                  type="button"
                  className="viewer-button zoom-button"
                  aria-label="Zoom artwork"
                  aria-pressed={zoomed}
                  onClick={() => {
                    motion.current?.cancel();
                    setZoomed(!zoomed);
                  }}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    aria-hidden="true"
                  >
                    <circle cx="10.5" cy="10.5" r="6.5" />
                    <path d="m15.4 15.4 5 5M7.5 10.5h6" />
                    {!zoomed && <path d="M10.5 7.5v6" />}
                  </svg>
                </button>
                <button
                  ref={closeButton}
                  type="button"
                  className="viewer-button"
                  aria-label="Close artwork"
                  onClick={() => void close()}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    aria-hidden="true"
                  >
                    <path d="m6 6 12 12M18 6 6 18" />
                  </svg>
                </button>
              </div>
            </div>
            <div
              key={index + ":" + zoomed}
              className="artwork-stage"
              data-zoomed={zoomed}
              role={zoomed ? "region" : undefined}
              aria-label={
                zoomed ? "Zoomed artwork, scroll to view details" : undefined
              }
              tabIndex={zoomed ? 0 : undefined}
              onTouchStart={(event) => {
                if (zoomed || event.touches.length !== 1) {
                  touch.current = null;
                  return;
                }
                touch.current = {
                  x: event.touches[0].clientX,
                  y: event.touches[0].clientY,
                };
              }}
              onTouchCancel={() => {
                touch.current = null;
              }}
              onTouchEnd={(event) => {
                const start = touch.current;
                touch.current = null;
                if (!start || event.touches.length) return;
                const end = event.changedTouches[0];
                if (!end) return;
                const x = end.clientX - start.x;
                const y = end.clientY - start.y;
                if (Math.abs(x) > 48 && Math.abs(x) > 1.5 * Math.abs(y))
                  changeArtwork(x < 0 ? 1 : -1);
              }}
            >
              <img
                ref={photo}
                id="artwork-image"
                src={selected.image}
                alt={selected.alt}
                loading="lazy"
                draggable={false}
              />
            </div>
            <div className="viewer-bottom">
              <div className="artwork-caption" role="status" aria-atomic="true">
                <strong>{selected.title}</strong>
                <span>
                  {selected.category} · {index + 1} / {works.length}
                </span>
              </div>
              <div className="viewer-nav">
                <button
                  type="button"
                  className="viewer-button"
                  aria-label="Previous artwork"
                  aria-controls="artwork-image"
                  onClick={() => changeArtwork(-1)}
                >
                  <Arrow direction={-1} />
                </button>
                <button
                  type="button"
                  className="viewer-button"
                  aria-label="Next artwork"
                  aria-controls="artwork-image"
                  onClick={() => changeArtwork(1)}
                >
                  <Arrow direction={1} />
                </button>
              </div>
            </div>
          </div>
        </dialog>
      </Container>
    </Section>
  );
}
