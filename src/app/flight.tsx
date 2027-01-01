import { type ReactNode, useId } from "react";
import { Wordmark } from "@/components/brand";
import styles from "./loading.module.css";

const route = "M 30 137 C 90 145 87 58 143 82 S 200 69 242 36";

export default function Flight({ message, compact = false }: { message: ReactNode; compact?: boolean }) {
  const trail = useId();
  return (
    <div className={compact ? `${styles.stage} ${styles.compact}` : styles.stage} role="status">
      <svg
        className={styles.flight}
        width="336"
        height="210"
        viewBox="-4 0 280 175"
        aria-hidden="true"
        fill="none"
        strokeLinecap="round"
      >
        <mask id={trail} maskUnits="userSpaceOnUse" x="0" y="0" width="280" height="175">
          <path d={route} pathLength="1" stroke="white" strokeWidth="6" className={styles.trail} />
        </mask>
        <g strokeWidth="2.5" strokeDasharray="4 7">
          <path d={route} stroke="#ded7cc" />
          <path d={route} stroke="var(--accent)" mask={`url(#${trail})`} />
        </g>
        <circle cx="30" cy="137" r="5" fill="var(--accent)" stroke="var(--ink)" strokeWidth="2" />
        <circle cx="242" cy="36" r="10" stroke="var(--accent)" strokeWidth="2" />
        <circle cx="242" cy="36" r="4" fill="var(--ink)" />
        <image
          href="/icon.svg"
          x="-32"
          y="-32"
          width="64"
          height="64"
          className={styles.plane}
          style={{ offsetPath: `path("${route}")` }}
        />
      </svg>
      <span className={styles.name}><Wordmark /></span>
      <span className={styles.label}>
        {compact ? <span className={styles.hiddenMessage}>{message}</span> : message}
        <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>
      </span>
    </div>
  );
}
