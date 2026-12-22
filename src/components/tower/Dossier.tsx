"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { getClaimedType } from "@/lib/claimedType";
import { prefersReducedMotion, useRoomDialog } from "./useRoomDialog";
import styles from "./Dossier.module.css";

// The papers on the watcher's desk, close up: a typed case file on the visitor, begun the moment
// they came in. The facts he has (when they arrived, what they are holding) are typed in already;
// the rest are blanks and question marks; and he is still typing his remarks as you read. A click
// anywhere or Escape puts it back.

/** What he types while you read, a line at a time. */
const REMARKS = ["Subject appears curious.", "Lingers over papers not meant for them.", "Is reading this now."];
/** Typing rhythm, in ms. */
const START_AFTER = 1100;
const KEY_MS = 46;
const KEY_JITTER = 70;
const SPACE_MS = 130;
const STOP_MS = 340; // after . , ? —
const LINE_MS = 1100; // carriage return between remarks

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const HOURS = ["twelve", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"];
const PAST = ["", "five past", "ten past", "a quarter past", "twenty past", "twenty-five past", "half past", "twenty-five to", "twenty to", "a quarter to", "ten to", "five to"];

const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s}`;
};

/** "The 16th of December, 2026," and "a Wednesday, at a quarter past nine in the evening." */
export function oldTimeyArrival(d: Date) {
  const date = `The ${ordinal(d.getDate())} of ${MONTHS[d.getMonth()]}, ${d.getFullYear()}`;
  const day = `a ${WEEKDAYS[d.getDay()]}`;
  const step = Math.round(d.getMinutes() / 5) % 12;
  let h = d.getHours() + (Math.round(d.getMinutes() / 5) === 12 || step >= 7 ? 1 : 0);
  h %= 24;
  let time: string;
  if (step === 0 && (h === 0 || h === 12)) time = h === 0 ? "at midnight" : "at noon";
  else {
    const part =
      h < 5 ? "in the small hours" : h < 12 ? "in the morning" : h < 18 ? "in the afternoon" : h < 22 ? "in the evening" : "at night";
    time = `at ${step === 0 ? `${HOURS[h % 12]} o'clock` : `${PAST[step]} ${HOURS[h % 12]}`} ${part}`;
  }
  return { date, time: `${day}, ${time}` };
}

/** What the visitor is holding, guessed harmlessly from the browser. */
function deviceLine() {
  const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  const ua = nav.userAgent;
  const tablet = /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
  if (tablet) return "A glass tablet, held in both hands.";
  if (nav.userAgentData?.mobile || /Mobi|iPhone|iPod|Android/i.test(ua)) return "A pocket telephone, held close.";
  return "A desk machine with a lit screen. Seated.";
}

interface Facts {
  number: string;
  date: string;
  time: string;
  device: string;
  /** The type the visitor told the thumb in the trench coat they are, if they did. */
  claimed: string | null;
}

/** Typed text: each letter struck a little harder or softer, a little high or low. */
function Ink({ text, seed = 1 }: { text: string; seed?: number }) {
  return (
    <>
      {Array.from(text).map((ch, i) => {
        const n = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
        const r = n - Math.floor(n);
        const r2 = (r * 7.31) % 1;
        return (
          <span key={i} className={styles.ch} style={{ top: `${((r - 0.5) * 0.09).toFixed(3)}em`, opacity: 0.68 + r2 * 0.32 }}>
            {ch}
          </span>
        );
      })}
    </>
  );
}

function Field({ label, children, seed }: { label: string; children: ReactNode; seed: number }) {
  return (
    <div className={styles.field}>
      <dt className={styles.label}>
        <Ink text={label} seed={seed} />
      </dt>
      <dd className={styles.value}>{children}</dd>
    </div>
  );
}

export interface DossierProps {
  open: boolean;
  onClose: () => void;
  /** The typewriter face's class (from next/font, e.g. Special_Elite). Falls back to Courier. */
  fontClassName?: string;
  /** Fired for every key struck while the remarks are typed live (the character; " " for space). */
  onType?: (ch: string) => void;
  /** Fired at the end of each typed line (a carriage return, a bell). */
  onCarriageReturn?: () => void;
}

export function Dossier({ open, onClose, fontClassName, onType, onCarriageReturn }: DossierProps) {
  const { stage, focusRef } = useRoomDialog(open, onClose, 420);
  const id = useId().replace(/:/g, "");
  const [facts, setFacts] = useState<Facts | null>(null);
  // how much of the remarks is typed: [line, characters]
  const [typed, setTyped] = useState<[number, number]>([0, 0]);
  // the latest callbacks, without restarting the typing when they change
  const onTypeRef = useRef(onType);
  const onReturnRef = useRef(onCarriageReturn);
  onTypeRef.current = onType;
  onReturnRef.current = onCarriageReturn;

  useEffect(() => {
    if (!open) return;
    const now = new Date();
    const { date, time } = oldTimeyArrival(now);
    setFacts({ number: String(1000 + Math.floor(Math.random() * 9000)), date, time, device: deviceLine(), claimed: getClaimedType() });

    if (prefersReducedMotion()) {
      setTyped([REMARKS.length - 1, REMARKS[REMARKS.length - 1].length]);
      return;
    }
    setTyped([0, 0]);
    let line = 0;
    let chars = 0;
    let timer: ReturnType<typeof setTimeout>;
    const strike = () => {
      const text = REMARKS[line];
      if (chars < text.length) {
        const ch = text[chars];
        chars += 1;
        setTyped([line, chars]);
        onTypeRef.current?.(ch);
        const delay = ch === " " ? SPACE_MS : /[.,?—]/.test(ch) ? STOP_MS : KEY_MS + Math.random() * KEY_JITTER;
        // now and then he hesitates, as if looking up at you
        timer = setTimeout(strike, delay + (Math.random() < 0.06 ? 420 : 0));
      } else if (line < REMARKS.length - 1) {
        onReturnRef.current?.();
        line += 1;
        chars = 0;
        timer = setTimeout(() => {
          setTyped([line, 0]);
          strike();
        }, LINE_MS);
      } else {
        onReturnRef.current?.();
      }
    };
    timer = setTimeout(strike, START_AFTER);
    return () => clearTimeout(timer);
  }, [open]);

  if (stage === "closed" || !facts) return null;

  const [line, chars] = typed;

  return (
    <div
      className={`${styles.overlay} ${fontClassName ?? ""}`}
      data-stage={stage}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      onClick={onClose}
    >
      <article className={styles.sheet}>
        <div className={styles.holes} aria-hidden>
          <span />
          <span />
        </div>

        <header className={styles.head}>
          <p className={styles.office}>
            <Ink text="Tower Office" seed={2} />
            <span className={styles.dot}>·</span>
            <Ink text="Dept. of Observation" seed={3} />
          </p>
          <p className={styles.form}>
            <Ink text="Form W-7" seed={4} />
          </p>
        </header>

        <h2 id={`${id}-title`} className={styles.title}>
          <Ink text="SUBJECT FILE" seed={5} /> <span className={styles.no}>№</span>{" "}
          <span className={styles.blank}>
            <Ink text={facts.number} seed={6} />
          </span>
        </h2>
        <div className={styles.rule} aria-hidden />

        <dl className={styles.fields}>
          <Field label="Arrived" seed={7}>
            <Ink text={`${facts.date},`} seed={8} />
            <br />
            <Ink text={`${facts.time}.`} seed={9} />
          </Field>
          <Field label="Entered by" seed={10}>
            <Ink text="The door at the foot of the tower." seed={11} />
          </Field>
          <Field label="Accompanied" seed={24}>
            <Ink text="By no one, apparently." seed={25} />
          </Field>
          <Field label="Device" seed={12}>
            <Ink text={facts.device} seed={13} />
          </Field>
          <Field label="Hand" seed={14}>
            <Ink text="Unknown." seed={15} />
          </Field>
          <Field label="Thumb" seed={16}>
            <Ink text="Undetermined — see coat." seed={17} />
          </Field>
          <Field label="Eyes" seed={26}>
            <Ink text="Restless." seed={27} />
          </Field>
          <Field label="Temperament" seed={18}>
            {facts.claimed ? (
              // what the visitor told the thumb in the trench coat (one line: it fits, the guess doesn't)
              <Ink text={`Claims to be: ${facts.claimed} (unverified)`} seed={21} />
            ) : (
              <>
                <span className={styles.visuallyHidden}>(crossed out: Nervous) </span>
                <span className={styles.struck} aria-hidden>
                  {Array.from("Nervous").map((ch, i) => (
                    <span key={i} className={styles.xed}>
                      <Ink text={ch} seed={19 + i} />
                      <span className={styles.x}>
                        <Ink text="x" seed={40 + i} />
                      </span>
                    </span>
                  ))}
                </span>{" "}
                <Ink text="????" seed={21} />
              </>
            )}
          </Field>
        </dl>

        <div className={styles.print} aria-hidden>
          <div className={styles.printBox} />
          <p>
            <Ink text="R. thumb — to be taken" seed={22} />
          </p>
        </div>

        <section className={styles.remarks}>
          <h3 className={styles.label}>
            <Ink text="Remarks" seed={23} />
          </h3>
          <p className={styles.visuallyHidden}>{REMARKS.join(" ")}</p>
          <div aria-hidden>
            {REMARKS.slice(0, line + 1).map((text, i) => {
              const shown = i < line ? text : text.slice(0, chars);
              return (
                <p key={i} className={styles.remark}>
                  <Ink text={shown} seed={30 + i} />
                  {i === line && <span className={styles.cursor} />}
                </p>
              );
            })}
          </div>
        </section>

        <footer className={styles.foot}>
          <span>
            <Ink text="Observer:" seed={40} />
          </span>
          <svg className={styles.signature} viewBox="0 0 160 40" aria-hidden>
            <path d="M6 28 C14 6 22 6 20 24 C18 34 30 14 36 18 C42 22 38 30 46 24 C56 14 60 8 62 20 C63 30 70 26 76 18 C80 12 84 24 92 22 C104 18 112 12 128 16 C138 18 146 22 154 18 M30 34 C60 30 96 31 140 28" />
          </svg>
          <span className={styles.page}>
            <Ink text="p. 1 of 1" seed={41} />
          </span>
        </footer>

        <div className={styles.stamp} aria-hidden>
          CONFIDENTIAL
        </div>
        <svg className={styles.coffee} viewBox="0 0 120 120" aria-hidden>
          <defs>
            <filter id={`${id}-ring`}>
              <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="4" />
              <feDisplacementMap in="SourceGraphic" scale="5" />
            </filter>
            <radialGradient id={`${id}-stain`}>
              <stop offset="0.78" stopColor="#7a4a1e" stopOpacity="0.05" />
              <stop offset="0.93" stopColor="#7a4a1e" stopOpacity="0.16" />
              <stop offset="1" stopColor="#7a4a1e" stopOpacity="0" />
            </radialGradient>
          </defs>
          <g filter={`url(#${id}-ring)`}>
            <circle cx="60" cy="60" r="46" fill={`url(#${id}-stain)`} />
            <circle cx="60" cy="60" r="45" fill="none" stroke="#6b3d16" strokeOpacity="0.38" strokeWidth="2.4" />
            <path d="M22 78 A44 44 0 0 1 70 17" fill="none" stroke="#6b3d16" strokeOpacity="0.2" strokeWidth="1.4" transform="translate(9 -5)" />
          </g>
        </svg>
        <svg className={styles.clip} viewBox="0 0 40 110" aria-hidden>
          <defs>
            <linearGradient id={`${id}-steel`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#6f685c" />
              <stop offset="0.45" stopColor="#ddd5c2" />
              <stop offset="1" stopColor="#857c6c" />
            </linearGradient>
          </defs>
          <path
            d="M12 96 V22 C12 10 28 10 28 22 V86 C28 100 6 100 6 86 V14 C6 -2 34 -2 34 14 V70"
            fill="none"
            stroke={`url(#${id}-steel)`}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </svg>
        <div className={styles.light} aria-hidden />
      </article>

      <button ref={(el) => void (focusRef.current = el)} type="button" className={styles.close}>
        Put the file back
      </button>
    </div>
  );
}
