import { useEffect, useRef } from "react";
import { api } from "./api";
import { sessionExpired } from "./sessionExpiry";

export function useAdminActivity(signedIn: boolean, onExpired: () => void) {
  const expire = useRef(onExpired);
  expire.current = onExpired;
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    let pending = false;
    let lastInput = 0;
    let lastSent = Date.now();
    const checkExpiry = () => {
      if (active && sessionExpired()) {
        active = false;
        expire.current();
      }
    };
    const lockTimer = window.setInterval(checkExpiry, 1000);
    window.addEventListener("studio-session-change", checkExpiry);
    window.addEventListener("focus", checkExpiry);
    document.addEventListener("visibilitychange", checkExpiry);
    checkExpiry();
    const input = (event: Event) => {
      if (event.isTrusted && document.visibilityState === "visible")
        lastInput = Date.now();
    };
    const events = [
      "pointerdown",
      "pointermove",
      "keydown",
      "scroll",
      "touchstart",
    ];
    for (const event of events)
      window.addEventListener(event, input, { passive: true, capture: true });
    const timer = window.setInterval(async () => {
      if (!active || pending || lastInput <= lastSent) return;
      pending = true;
      const sent = lastInput;
      try {
        await api("/admin/activity", "POST", {});
        lastSent = sent;
      } catch (error) {
        if (active && (error as { status?: number }).status === 401)
          expire.current();
      } finally {
        pending = false;
      }
    }, 10000);
    return () => {
      active = false;
      clearInterval(timer);
      clearInterval(lockTimer);
      window.removeEventListener("studio-session-change", checkExpiry);
      window.removeEventListener("focus", checkExpiry);
      document.removeEventListener("visibilitychange", checkExpiry);
      for (const event of events)
        window.removeEventListener(event, input, true);
    };
  }, [signedIn]);
}
