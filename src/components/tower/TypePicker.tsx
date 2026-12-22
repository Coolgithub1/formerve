"use client";

// "Which one, then?": sixteen paper price tags hanging on strings from brass rails, like a shop
// display, one per personality type. They sway on their own; hover (or keyboard focus) swings one
// and lifts it; picking yanks it off its string toward the middle of the screen.
// Keys: arrows move (by row and column), Home/End, Enter/Space picks, Escape is "never mind".

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import styles from "./TypePicker.module.css";

const TYPES = [
  "INTJ", "INTP", "ENTJ", "ENTP",
  "INFJ", "INFP", "ENFJ", "ENFP",
  "ISTJ", "ISFJ", "ESTJ", "ESFJ",
  "ISTP", "ISFP", "ESTP", "ESFP",
] as const;

/** How long the yank plays before onPick; how long the rack takes to go on "never mind". */
const PICK_MS = 600;
const CANCEL_MS = 280;

const NARROW = "(max-width: 560px)";
function subscribe(cb: () => void) {
  const mq = window.matchMedia(NARROW);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
/** 8 tags to a rail, or 4 on a phone. */
function useColumns() {
  const narrow = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
  return narrow ? 4 : 8;
}

/** A steady, per-tag sway so no two hang alike. */
function swayOf(i: number): CSSProperties {
  const r = (k: number) => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
  return {
    "--sway": `${(1.6 + r(1) * 2.2).toFixed(2)}deg`,
    "--sway-dur": `${(2.6 + r(2) * 1.8).toFixed(2)}s`,
    "--sway-delay": `${(-r(3) * 4).toFixed(2)}s`,
  } as CSSProperties;
}

export function TypePicker({
  onPick,
  onCancel,
  onHover,
}: {
  onPick: (type: string) => void;
  onCancel: () => void;
  /** Called whenever a different tag is hovered or focused (for a little tick sound). */
  onHover?: () => void;
}) {
  const cols = useColumns();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [focus, setFocus] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const activeRef = useRef<number | null>(null);
  const [picked, setPicked] = useState<{ type: string; fly: CSSProperties } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const doneRef = useRef(false);
  const cbs = useRef({ onPick, onCancel, onHover });
  cbs.current = { onPick, onCancel, onHover };

  const point = useCallback((i: number | null) => {
    if (i !== null && i !== activeRef.current) cbs.current.onHover?.();
    activeRef.current = i;
    setActive(i);
  }, []);

  const pick = useCallback((i: number) => {
    if (doneRef.current) return;
    doneRef.current = true;
    const el = refs.current[i]?.querySelector<HTMLElement>("[data-tag]");
    const box = el?.getBoundingClientRect();
    const fly = box
      ? ({
          "--fly-x": `${(window.innerWidth / 2 - (box.left + box.width / 2)).toFixed(0)}px`,
          "--fly-y": `${(window.innerHeight * 0.45 - (box.top + box.height / 2)).toFixed(0)}px`,
        } as CSSProperties)
      : {};
    setPicked({ type: TYPES[i], fly });
    window.setTimeout(() => cbs.current.onPick(TYPES[i]), PICK_MS);
  }, []);

  const cancel = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    setLeaving(true);
    window.setTimeout(() => cbs.current.onCancel(), CANCEL_MS);
  }, []);

  // Hand the keyboard to the rack straight away (no ring unless the visitor is using keys).
  useEffect(() => {
    refs.current[0]?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancel]);

  const move = (to: number) => {
    const n = Math.max(0, Math.min(TYPES.length - 1, to));
    setFocus(n);
    refs.current[n]?.focus({ preventScroll: true });
    point(n);
  };

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (doneRef.current) return;
    const at = focus;
    const col = at % cols;
    const map: Record<string, number> = {
      ArrowRight: col === cols - 1 ? at - col : at + 1,
      ArrowLeft: col === 0 ? at + cols - 1 : at - 1,
      ArrowDown: (at + cols) % TYPES.length,
      ArrowUp: (at - cols + TYPES.length) % TYPES.length,
      Home: at - col,
      End: at - col + cols - 1,
    };
    if (e.key in map) {
      e.preventDefault();
      move(e.ctrlKey && (e.key === "Home" || e.key === "End") ? (e.key === "Home" ? 0 : TYPES.length - 1) : map[e.key]);
    }
  };

  const rows: number[][] = [];
  for (let r = 0; r < TYPES.length / cols; r++) rows.push(Array.from({ length: cols }, (_, c) => r * cols + c));

  return (
    <div
      className={styles.dock}
      data-state={picked ? "picked" : leaving ? "leaving" : undefined}
      style={{ "--cols": cols } as CSSProperties}
    >
      <div className={styles.rack} role="radiogroup" aria-label="Which one, then?" onKeyDown={onKeyDown}>
        {rows.map((row, r) => (
          <div key={r} className={styles.shelf} style={{ "--r": r } as CSSProperties}>
            <div className={styles.rail} aria-hidden>
              <span className={styles.bracket} data-side="left" />
              <span className={styles.bracket} data-side="right" />
            </div>
            <div className={styles.pegs}>
              {row.map((i) => {
                const type = TYPES[i];
                const isPicked = picked?.type === type;
                return (
                  <div key={type} className={styles.peg} style={{ "--i": i } as CSSProperties} data-state={picked ? (isPicked ? "picked" : "other") : undefined}>
                    <button
                      ref={(el) => {
                        refs.current[i] = el;
                      }}
                      type="button"
                      role="radio"
                      aria-checked={isPicked}
                      tabIndex={focus === i ? 0 : -1}
                      className={`${styles.hanger} cursor-pointer`}
                      style={swayOf(i)}
                      data-active={active === i ? "" : undefined}
                      onClick={() => {
                        setFocus(i);
                        pick(i);
                      }}
                      onMouseEnter={() => !doneRef.current && point(i)}
                      onMouseLeave={() => {
                        const f = refs.current.findIndex((el) => el && el === document.activeElement && el.matches(":focus-visible"));
                        point(f >= 0 ? f : null);
                      }}
                      onFocus={(e) => {
                        setFocus(i);
                        if (e.currentTarget.matches(":focus-visible")) point(i);
                      }}
                      onBlur={() => activeRef.current === i && point(null)}
                    >
                      <span className={styles.hook} aria-hidden />
                      <span className={styles.string} aria-hidden />
                      <span className={styles.tag} data-tag style={isPicked ? picked.fly : undefined}>
                        <span className={styles.paper}>
                          <span className={styles.letters}>{type}</span>
                          <span className={styles.rule} aria-hidden />
                        </span>
                        <span className={styles.eyelet} aria-hidden />
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <button type="button" className={`${styles.cancel} cursor-pointer`} onClick={cancel}>
        Never mind
      </button>
    </div>
  );
}
