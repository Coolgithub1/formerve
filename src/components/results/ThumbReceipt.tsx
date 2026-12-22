"use client";

import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import type { PersonalityResult } from "@/lib/types";
import { assetUrl } from "@/lib/assetUrl";
import { getClaimedTypeFor } from "@/lib/claimedType";
import { RECEIPT_HEIGHT, RECEIPT_WIDTH, receiptFor } from "./receipts";
import { printStats } from "./receiptPrint";
import { Watcher } from "@/components/buddy/Watcher";
import styles from "./ThumbReceipt.module.css";

// The pay-off of the tower: your thumb's receipt. It feeds out of a till printer's slot, barcode
// first, so the thumb and the four letters come last, while the watcher, standing on it, has his
// say. The receipts are Natalia's designs; the scores are yours.

/** The speech bubble's outline: a hand-wobbled ellipse whose lower left opens into the tail. */
function bubblePath() {
  const cx = 150;
  const cy = 62;
  const rx = 128;
  const ry = 50;
  const tip = { x: 10, y: 128 };
  const points: string[] = [];
  for (let deg = 0; deg < 360; deg += 5) {
    if (deg > 115 && deg < 150) continue;
    const a = (deg * Math.PI) / 180;
    const wobble = 1 + 0.035 * Math.sin(5 * a + 0.6) + 0.02 * Math.sin(11 * a + 2);
    points.push(`${(cx + rx * wobble * Math.cos(a)).toFixed(1)},${(cy + ry * wobble * Math.sin(a)).toFixed(1)}`);
    if (deg === 115) points.push(`${tip.x},${tip.y}`);
  }
  return `M${points.join(" L")} Z`;
}
const BUBBLE = bubblePath();

// layout effect: the claim is read after mount (no hydration mismatch) but before the first paint,
// so the panel never visibly re-lays itself out for the bigger bubble
const useClientLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

type Claim = "none" | "match" | "mismatch";

function Bubble({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div className={className}>
      <svg viewBox="0 0 290 140" className={styles.bubbleShape} aria-hidden>
        <path d={BUBBLE} transform="translate(7 8)" fill="#000" />
        <path d={BUBBLE} fill="#fff" />
        <path d={BUBBLE} fill="none" stroke="#050505" strokeWidth="5" strokeLinejoin="round" />
      </svg>
      <p className={styles.bubbleText}>{children}</p>
    </div>
  );
}

type Props = {
  result: PersonalityResult;
  /** the barcode was pressed: share the result */
  onShare: () => void;
  /** the link has just been copied */
  shared: boolean;
};

export function ThumbReceipt({ result, onShare, shared }: Props) {
  const code = result.type.code;
  const receipt = receiptFor(code);
  const rule = receipt?.rule ?? 0;
  const stats = useMemo(() => printStats(result.scores, rule), [result.scores, rule]);
  const [claimed, setClaimed] = useState<string | null>(null);
  useClientLayoutEffect(() => setClaimed(getClaimedTypeFor(code)), [code]);
  // the paper waits for its picture, so it never feeds out blank
  const [loaded, setLoaded] = useState(false);
  if (!receipt) return null;

  const claim: Claim = !claimed ? "none" : claimed === code ? "match" : "mismatch";

  return (
    <section className={styles.panel} data-claim={claim} data-printing={loaded}>
      <h1 className="sr-only">
        Your thumb&rsquo;s receipt: {code}, {receipt.title}
      </h1>
      <div className={styles.bubbles}>
        <Watcher className={styles.watcher} />
        {claim === "none" && <Bubble className={styles.bubble}>This one&rsquo;s yours.</Bubble>}
        {claim === "match" && (
          <Bubble className={`${styles.bubble} ${styles.wide}`}>
            <span className={styles.line}>Told ya.</span> <span className={styles.line}>Thumbs don&rsquo;t lie.</span>
          </Bubble>
        )}
        {claim === "mismatch" && (
          <>
            <Bubble className={`${styles.bubble} ${styles.wide}`}>
              <span className={styles.line}>
                You said <span className={styles.code}>{claimed}</span>.
              </span>{" "}
              <span className={styles.line}>
                Your thumb says <span className={styles.code}>{code}</span>.
              </span>
            </Bubble>
            <Bubble className={`${styles.bubble} ${styles.second}`}>Thumbs don&rsquo;t lie.</Bubble>
          </>
        )}
      </div>

      <div className={styles.slot} aria-hidden />
      <div className={styles.feed}>
        <div className={styles.paper}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a plain static export */}
          <img
            ref={(img) => {
              if (img?.complete) setLoaded(true); // cached: it loaded before React was listening
            }}
            src={assetUrl(receipt.src)}
            width={RECEIPT_WIDTH}
            height={RECEIPT_HEIGHT}
            onLoad={() => setLoaded(true)}
            onError={() => setLoaded(true)}
            alt={`${code}. ${receipt.title}. ${receipt.text}`}
          />
          {/* the same scores are written out in the chart beside the receipt */}
          <svg className={styles.stats} viewBox={`0 0 ${RECEIPT_WIDTH} ${RECEIPT_HEIGHT}`} aria-hidden>
            {stats.map(({ d, matrix, stroke }, i) => (
              <path
                key={i}
                d={d}
                transform={matrix && `matrix(${matrix.join(" ")})`}
                stroke={stroke ? "currentColor" : undefined}
                strokeWidth={stroke}
              />
            ))}
          </svg>
          <button type="button" className={styles.barcode} onClick={onShare} aria-label="Share your results: copy the link">
            {shared && <span className={styles.stamp}>Copied!</span>}
          </button>
        </div>
      </div>
      <p className="sr-only" role="status">
        {shared ? "Link copied" : ""}
      </p>
    </section>
  );
}
