"use client";

import { useRef, type PointerEvent } from "react";

/** Phones: the reel fills the screen and scrolling past it is how you say no (same width as Tailwind's max-sm). */
export const PHONE = "(max-width: 639px)";

/** How far up (share of the screen), or how fast (px per ms), a drag has to go to count as scrolling on. */
const FAR = 0.16;
const FAST = 0.45;
/** Smaller moves are taps, or a finger resting. */
const MIN_PX = 24;

/** Did this drag scroll the reel away? `up` is how far the finger went up, in px. */
export function isScrollOn(up: number, ms: number, screenHeight: number): boolean {
  return up >= MIN_PX && (up >= screenHeight * FAR || up / Math.max(1, ms) >= FAST);
}

/**
 * Lets a full-screen reel be scrolled away like in a phone feed: the card follows the finger (through
 * the CSS variable --drag), and letting go far or fast enough calls `onScrollOn`; otherwise it
 * springs back. Spread the handlers on the element around the card. Does nothing on bigger screens.
 */
export function useScrollOn({ enabled, onScrollOn }: { enabled: boolean; onScrollOn: () => void }) {
  const drag = useRef<{ id: number; y: number; at: number; card: HTMLElement | null } | null>(null);

  const follow = (card: HTMLElement | null, y: number, held: boolean) => {
    card?.style.setProperty("--drag", `${y}px`);
    card?.toggleAttribute("data-held", held);
  };

  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (!enabled || !e.isPrimary || drag.current || !window.matchMedia(PHONE).matches) return;
      if ((e.target as HTMLElement).closest("button")) return; // the sound switch
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { id: e.pointerId, y: e.clientY, at: e.timeStamp, card: e.currentTarget.querySelector<HTMLElement>(".reel-card") };
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const y = e.clientY - d.y;
      follow(d.card, y < 0 ? y : y * 0.15, true); // there's no going back, so downward only gives a little
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      if (enabled && isScrollOn(d.y - e.clientY, e.timeStamp - d.at, window.innerHeight)) {
        d.card?.removeAttribute("data-held"); // flies on from where the finger left it
        onScrollOn();
      } else follow(d.card, 0, false);
    },
    onPointerCancel(e: PointerEvent<HTMLElement>) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      follow(d.card, 0, false);
    },
  };
}
