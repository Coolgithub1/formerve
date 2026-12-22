"use client";

import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "./useRoomDialog";
import styles from "./ClaimSlip.module.css";

// When the visitor tells the thumb in the trench coat their type, the watcher files it: a small
// typed index card slides into the top-left corner, paper-clipped, and types itself out letter by
// letter, "SUBJECT CLAIMS TO BE:" and then the four letters, big. Then a red rubber stamp thumps
// down across it at an angle: UNVERIFIED. (The quiz will verify it; see CoatThumbReveal.)

const HEADER = "SUBJECT CLAIMS TO BE:";
/** Typing rhythm, in ms. */
const START_AFTER = 640; // once the card has slid in
const KEY_MS = 42;
const KEY_JITTER = 60;
const SPACE_MS = 120;
const BIG_KEY_MS = 170; // the type's letters are struck slow and hard
const BEFORE_TYPE = 420;
const BEFORE_STAMP = 520;
/** When the stamp, falling, meets the paper (matches the stamp-thump keyframes). */
const STAMP_IMPACT_MS = 150;
const EXIT_MS = 380;

export interface ClaimSlipProps {
  /** The claimed four-letter type; null hides the slip. */
  type: string | null;
  /** Fired for every key struck while the card types itself ("" never; " " for space). */
  onType?: (ch: string) => void;
  /** Fired the moment the UNVERIFIED stamp hits the card. */
  onStamp?: () => void;
}

/** Typed text: each letter struck a little harder or softer, a little high or low. */
function Ink({ text, seed }: { text: string; seed: number }) {
  return (
    <>
      {Array.from(text).map((ch, i) => {
        const n = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
        const r = n - Math.floor(n);
        const r2 = (r * 7.31) % 1;
        return (
          <span key={i} className={styles.ch} style={{ top: `${((r - 0.5) * 0.1).toFixed(3)}em`, opacity: 0.7 + r2 * 0.3 }}>
            {ch}
          </span>
        );
      })}
    </>
  );
}

export function ClaimSlip({ type, onType, onStamp }: ClaimSlipProps) {
  // the type on the card: kept through the exit, so it slides away still filled in
  const [shown, setShown] = useState<string | null>(type);
  const [leaving, setLeaving] = useState(false);
  // how far along it is: characters of the header, characters of the type, and the stamp
  const [header, setHeader] = useState(0);
  const [letters, setLetters] = useState(0);
  const [stamped, setStamped] = useState(false);
  const onTypeRef = useRef(onType);
  const onStampRef = useRef(onStamp);
  onTypeRef.current = onType;
  onStampRef.current = onStamp;

  // in: (re)type the card for the new claim; out: slide away, then unmount
  useEffect(() => {
    if (!type) {
      setLeaving(true);
      const t = setTimeout(() => {
        setShown(null);
        setLeaving(false);
      }, EXIT_MS);
      return () => clearTimeout(t);
    }

    setShown(type);
    setLeaving(false);
    if (prefersReducedMotion()) {
      setHeader(HEADER.length);
      setLetters(type.length);
      setStamped(true);
      onStampRef.current?.();
      return;
    }

    setHeader(0);
    setLetters(0);
    setStamped(false);
    const timers: ReturnType<typeof setTimeout>[] = [];
    let at = START_AFTER;
    const at_ = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));

    Array.from(HEADER).forEach((ch, i) => {
      at_(at, () => {
        setHeader(i + 1);
        onTypeRef.current?.(ch);
      });
      at += ch === " " ? SPACE_MS : KEY_MS + Math.random() * KEY_JITTER + (Math.random() < 0.05 ? 300 : 0);
    });
    at += BEFORE_TYPE;
    Array.from(type).forEach((ch, i) => {
      at_(at, () => {
        setLetters(i + 1);
        onTypeRef.current?.(ch);
      });
      at += BIG_KEY_MS + Math.random() * 50;
    });
    at += BEFORE_STAMP;
    at_(at, () => setStamped(true));
    at_(at + STAMP_IMPACT_MS, () => onStampRef.current?.());
    return () => timers.forEach(clearTimeout);
  }, [type]);

  if (!shown) return null;

  const typing = header < HEADER.length || letters < shown.length;

  return (
    <aside className={styles.slip} data-leaving={leaving || undefined} aria-live="polite">
      <p className={styles.visuallyHidden}>
        {stamped ? `Subject claims to be: ${shown}. Unverified.` : ""}
      </p>
      <div className={styles.card} data-stamped={stamped || undefined} aria-hidden>
        <p className={styles.header}>
          <Ink text={HEADER.slice(0, header)} seed={3} />
          {typing && letters === 0 && <span className={styles.cursor} />}
        </p>
        <p className={styles.type}>
          <Ink text={shown.slice(0, letters)} seed={shown.charCodeAt(0)} />
          {typing && letters > 0 && <span className={styles.cursor} />}
        </p>
        <p className={styles.file}>
          <Ink text="Ref. W-7 · pending" seed={9} />
        </p>
        {stamped && (
          <div className={styles.stamp}>
            <span>UNVERIFIED</span>
          </div>
        )}
      </div>
      <svg className={styles.clip} viewBox="0 0 40 110" aria-hidden>
        <defs>
          <linearGradient id="claim-slip-steel" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#6f685c" />
            <stop offset="0.45" stopColor="#e4dcc8" />
            <stop offset="1" stopColor="#857c6c" />
          </linearGradient>
        </defs>
        <path
          d="M12 96 V22 C12 10 28 10 28 22 V86 C28 100 6 100 6 86 V14 C6 -2 34 -2 34 14 V70"
          fill="none"
          stroke="url(#claim-slip-steel)"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </svg>
    </aside>
  );
}
