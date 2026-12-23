import type { Ref } from "react";
import { assetUrl } from "@/lib/assetUrl";
import art from "./lady.json";
import styles from "./buddy.module.css";

const pct = (n: number) => `${n * 100}%`;

/** The bad thumb as a small paper cut-out (made by tools/tower/buddy.py). Her open mouth is a layer of
 * its own: whoever holds `mouth` fades it in and out as she talks. */
export function Lady({ className = "", mouth }: { className?: string; mouth?: Ref<HTMLImageElement> }) {
  const { left, top, width, height } = art.lips;
  return (
    <div className={`${styles.watcher} ${className}`} style={{ aspectRatio: art.aspect }} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element -- a plain static export */}
      <img src={assetUrl("/tower/lady-buddy.webp")} alt="" draggable={false} />
      {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
      <img
        ref={mouth}
        src={assetUrl("/tower/lady-buddy-mouth.webp")}
        alt=""
        draggable={false}
        className={styles.mouth}
        style={{ left: pct(left), top: pct(top), width: pct(width), height: pct(height), opacity: 0 }}
      />
    </div>
  );
}
