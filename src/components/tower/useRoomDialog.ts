"use client";

import { useEffect, useRef, useState } from "react";

/**
 * What the tower's close-up overlays share: stay mounted while they animate out, move focus into
 * the dialog when it opens and back where it was when it closes, and close on Escape.
 *
 * `stage` is "closed" (render nothing), "open" or "closing" (playing the exit, `exitMs` long).
 */
export function useRoomDialog(open: boolean, onClose: () => void, exitMs: number) {
  const [stage, setStage] = useState<"closed" | "open" | "closing">(open ? "open" : "closed");
  const focusRef = useRef<HTMLElement | null>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (open) {
      setStage("open");
      return;
    }
    setStage((s) => (s === "closed" ? s : "closing"));
    const t = setTimeout(() => setStage("closed"), exitMs);
    return () => clearTimeout(t);
  }, [open, exitMs]);

  // focus in on open, back out on close
  useEffect(() => {
    if (!open) return;
    returnTo.current = document.activeElement as HTMLElement | null;
    const f = requestAnimationFrame(() => focusRef.current?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(f);
      const back = returnTo.current;
      if (back && document.contains(back)) back.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
      } else if (e.key === "Tab") {
        // each overlay has a single control: keep focus on it while it is open
        e.preventDefault();
        focusRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return { stage, focusRef };
}

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
