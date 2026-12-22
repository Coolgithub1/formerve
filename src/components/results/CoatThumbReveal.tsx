"use client";

import { useEffect, useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";
import { assetUrl } from "@/lib/assetUrl";
import { getClaimedTypeFor } from "@/lib/claimedType";
import { coatThumbFor } from "./coatThumbs";
import styles from "./CoatThumbReveal.module.css";

// The pay-off of the tower: the watcher opened his coat, and this is the thumb he unhooks for you.
// It hangs from a brass rail on the coat's velvet lining, swings in and settles, with its paper
// price tag on a string, while he says so in his old-timey speech bubble.

/** CSS pixels per image pixel (the cut-outs are drawn at 3× the photo). */
const SCALE = 1.4;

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
// so the stage never visibly re-lays itself out for the bigger bubble
const useClientLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

type Claim = "none" | "match" | "mismatch";

function Bubble({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div className={className}>
      <svg viewBox="0 0 290 140" className={styles.bubbleShape} aria-hidden>
        <path d={BUBBLE} transform="translate(7 8)" fill="#120c07" />
        <path d={BUBBLE} fill="#f3e4bd" />
        <path d={BUBBLE} fill="none" stroke="#1a110a" strokeWidth="5" strokeLinejoin="round" />
      </svg>
      <p className={styles.bubbleText}>{children}</p>
    </div>
  );
}

export function CoatThumbReveal({ code }: { code: string }) {
  const thumb = coatThumbFor(code);
  const [claimed, setClaimed] = useState<string | null>(null);
  useClientLayoutEffect(() => setClaimed(getClaimedTypeFor(code)), [code]);
  if (!thumb) return null;

  const claim: Claim = !claimed ? "none" : claimed === code ? "match" : "mismatch";

  const w = thumb.width * SCALE;
  const h = thumb.height * SCALE;
  const hookY = thumb.hookY * SCALE;
  // the stage is as tall as the thumb hangs below its rail; the bubble keeps clear of its right side
  const vars = {
    "--thumb-drop": `${Math.round(h - hookY)}px`,
    "--thumb-right": `${Math.round(w / 2)}px`,
  } as CSSProperties;

  return (
    <section className={styles.panel} style={vars} aria-label={`Your thumb: No. ${thumb.no}, ${thumb.title}`}>
      <div className={styles.lining} aria-hidden />
      <div className={styles.stage} data-claim={claim}>
        <div className={styles.rail} aria-hidden />

        <div className={styles.hanger}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a plain static export */}
          <img
            className={styles.thumb}
            src={assetUrl(thumb.src)}
            width={thumb.width}
            height={thumb.height}
            alt={`A little thumb on a hook: No. ${thumb.no}, ${thumb.title}`}
            style={{ width: w, height: h, left: -w / 2, top: -hookY }}
          />
          <svg className={styles.string} viewBox="0 0 144 80" aria-hidden>
            <path d="M142 6 C 116 18, 84 40, 34 66" />
          </svg>
          <div className={styles.tag}>
            <span className={styles.hole} aria-hidden />
            <p className={styles.no}>No. {thumb.no}</p>
            <p className={styles.title}>{thumb.title}</p>
            <p className={styles.note}>{thumb.note}</p>
            <p className={styles.price}>{thumb.price}</p>
          </div>
        </div>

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
      <p className={styles.caption}>From the lining of the watcher&rsquo;s coat</p>
    </section>
  );
}
