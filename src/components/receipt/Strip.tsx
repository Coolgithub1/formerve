import type { ReactNode } from "react";
import styles from "./receipt.module.css";

/** A strip of receipt paper lying on the page, its lower edge torn. */
export function Strip({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`${styles.strip} ${className}`}>
      <div>{children}</div>
    </div>
  );
}
