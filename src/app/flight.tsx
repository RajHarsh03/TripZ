import styles from "./loading.module.css";

export default function Flight() {
  return (
    <main className={styles.stage} role="status">
      <svg
        className={styles.flight}
        width="324"
        height="216"
        viewBox="0 0 270 180"
        aria-hidden="true"
      >
        <path
          d="M 38 142 C 114 148 58 68 135 90 S 158 32 232 38"
          stroke="var(--accent)"
          strokeWidth="2.5"
          strokeDasharray="5 7"
          strokeLinecap="round"
          fill="none"
        />
        <image
          href="/icon.svg"
          x="-32"
          y="-32"
          width="64"
          height="64"
          className={styles.plane}
        />
      </svg>
      <span className={styles.label}>Loading…</span>
      <span className={styles.name}>TripZ</span>
    </main>
  );
}
