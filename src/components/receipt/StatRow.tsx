import type { ReactNode } from "react";
import styles from "./receipt.module.css";

// The score rows of Natalia's receipts, for the rest of the site: a word and a percentage over a
// line, then an outlined bar between two letters, inked by the winning percentage.

/** An outlined bar with a solid run of ink from `from` to `to` (0–100). */
export function ReceiptBar({ from, to, delayMs = 0 }: { from: number; to: number; delayMs?: number }) {
  return (
    <div className={styles.bar}>
      <span className={styles.ink} style={{ left: `${from}%`, right: `${100 - to}%`, transitionDelay: `${delayMs}ms` }} />
    </div>
  );
}

interface Props {
  label: ReactNode;
  value: ReactNode;
  /** What stands at each end of the bar. */
  low: string;
  high: string;
  /** 0 = all the way to `low`, 100 = all the way to `high`; null = nothing known yet (an empty bar). */
  score: number | null;
  /** The likely range, drawn as a bracket under the bar. */
  range?: [number, number];
  delayMs?: number;
}

export function StatRow({ label, value, low, high, score, range, delayMs }: Props) {
  // like the receipts, the ink runs from the winning side's far end by the winning percentage
  const [from, to] = score === null ? [50, 50] : score > 50 ? [0, score] : [score, 100];
  return (
    <div>
      <div className={styles.head}>
        <span>{label}</span>
        <span>{value}</span>
      </div>
      <div className={styles.scale}>
        <span>{low}</span>
        <div className={styles.track}>
          <ReceiptBar from={from} to={to} delayMs={delayMs} />
          {range && <span className={styles.range} style={{ left: `${range[0]}%`, right: `${100 - range[1]}%` }} />}
        </div>
        <span>{high}</span>
      </div>
    </div>
  );
}
