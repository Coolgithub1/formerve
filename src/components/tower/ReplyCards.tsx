"use client";

// The visitor's replies to the thumb: old paper admission tickets that flip up from the bottom of
// the screen one after another. Hover (or keyboard focus) lifts and straightens a ticket and a
// little pointing hand appears beside it; picking stamps that ticket and lets the others drop away.
// Keys: arrows move between tickets, Enter/Space picks, 1–4 pick directly.

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import styles from "./ReplyCards.module.css";

export type ReplyOption = { id: string; label: string };

/** How long the exit plays before onPick is called. */
const EXIT_MS = 350;
/** Each ticket's resting tilt, in degrees. */
const TILTS = [-3, 2.2, -1.6, 2.8];

export function ReplyCards({
  options,
  onPick,
  onHover,
}: {
  options: ReplyOption[];
  onPick: (id: string) => void;
  /** Called whenever a different ticket is hovered or focused (for a little tick sound). */
  onHover?: () => void;
}) {
  const cards = options.slice(0, 4);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [active, setActive] = useState<number | null>(null);
  const activeRef = useRef<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const pickedRef = useRef(false);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const onHoverRef = useRef(onHover);
  onHoverRef.current = onHover;

  const point = useCallback((i: number | null) => {
    if (i !== null && i !== activeRef.current) onHoverRef.current?.();
    activeRef.current = i;
    setActive(i);
  }, []);

  const pick = useCallback((id: string) => {
    if (pickedRef.current) return;
    pickedRef.current = true;
    setPicked(id);
    window.setTimeout(() => onPickRef.current(id), EXIT_MS);
  }, []);

  const focusCard = useCallback(
    (i: number) => {
      const el = refs.current[i];
      if (!el) return;
      el.focus({ preventScroll: true });
      point(i);
    },
    [point],
  );

  // Number keys pick from anywhere; arrows bring keyboard focus onto the tickets.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (pickedRef.current || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= cards.length) {
        e.preventDefault();
        pick(cards[n - 1].id);
        return;
      }
      const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (e.key === "Home" || e.key === "End" || dir) {
        e.preventDefault();
        const at = refs.current.findIndex((el) => el && el === document.activeElement);
        const next =
          e.key === "Home" ? 0 : e.key === "End" ? cards.length - 1 : at < 0 ? (dir > 0 ? 0 : cards.length - 1) : (at + dir + cards.length) % cards.length;
        focusCard(next);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cards, pick, focusCard]);

  return (
    <div className={styles.dock} data-picked={picked ? "" : undefined}>
      <ul className={styles.row} role="group" aria-label="Your reply">
        {cards.map((o, i) => {
          const state = picked === null ? undefined : picked === o.id ? "picked" : "dropped";
          return (
            <li
              key={o.id}
              className={styles.slot}
              data-state={state}
              style={
                {
                  "--i": i,
                  "--n": cards.length,
                  "--tilt": `${TILTS[i % TILTS.length]}deg`,
                } as CSSProperties
              }
            >
              <button
                ref={(el) => {
                  refs.current[i] = el;
                }}
                type="button"
                className={`${styles.card} cursor-pointer`}
                data-active={active === i ? "" : undefined}
                tabIndex={active === null ? (i === 0 ? 0 : -1) : active === i ? 0 : -1}
                disabled={picked !== null}
                aria-keyshortcuts={String(i + 1)}
                onClick={() => pick(o.id)}
                onMouseEnter={() => point(i)}
                onMouseLeave={() => {
                  const f = refs.current.findIndex((el) => el && el === document.activeElement && el.matches(":focus-visible"));
                  point(f >= 0 ? f : null);
                }}
                onFocus={(e) => {
                  if (e.currentTarget.matches(":focus-visible")) point(i);
                }}
                onBlur={() => activeRef.current === i && point(null)}
              >
                <span className={styles.hand} aria-hidden>
                  ☞
                </span>
                <span className={styles.ticket}>
                  <span className={styles.paper}>
                    <span className={styles.stub} aria-hidden>
                      <span className={styles.no}>N°</span>
                      <span className={styles.num}>{i + 1}</span>
                    </span>
                    <span className={styles.label}>{o.label}</span>
                  </span>
                </span>
                <span className={styles.stamp} aria-hidden>
                  Noted
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
