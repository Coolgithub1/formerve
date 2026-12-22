import type { Ref } from "react";
import { assetUrl } from "@/lib/assetUrl";
import art from "./art.json";
import styles from "./buddy.module.css";

const pct = (n: number) => `${n * 100}%`;

/** The watcher as a small paper cut-out (made by tools/tower/buddy.py). His mustache is a layer of
 * its own, in two halves, so whoever holds `mustache` can twirl it and flap its tips. */
export function Watcher({ className = "", mustache }: { className?: string; mustache?: Ref<HTMLDivElement> }) {
  const { left, top, width, height, pivotY } = art.mustache;
  return (
    <div className={`${styles.watcher} ${className}`} style={{ aspectRatio: art.aspect }} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element -- a plain static export */}
      <img src={assetUrl("/tower/buddy.webp")} alt="" draggable={false} />
      <div
        ref={mustache}
        className={styles.mustache}
        style={{ left: pct(left), top: pct(top), width: pct(width), height: pct(height), transformOrigin: `50% ${pct(pivotY)}` }}
      >
        {["inset(-50% 50% -50% -50%)", "inset(-50% -50% -50% 50%)"].map((half) => (
          // eslint-disable-next-line @next/next/no-img-element -- as above
          <img key={half} src={assetUrl("/tower/buddy-mustache.webp")} alt="" draggable={false} style={{ clipPath: half, transformOrigin: `50% ${pct(pivotY)}` }} />
        ))}
      </div>
    </div>
  );
}
