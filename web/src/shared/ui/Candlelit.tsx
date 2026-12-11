import styles from "./Candlelit.module.css";

/*
 * Decorations that only appear in the Candlelit theme (CSS hides them otherwise).
 * All are decorative: hidden from screen readers.
 */

// Left position (%), how high it floats (px) and its height (px): irregular on purpose.
const CANDLES = [
  [3, 14, 30], [12, 2, 18], [21, 20, 26], [30, 6, 34], [40, 18, 22], [49, 2, 30],
  [58, 16, 24], [67, 4, 32], [76, 20, 22], [85, 8, 28], [94, 18, 24],
] as const;

/** A row of floating candles above the board. Their flames flicker unless motion is reduced. */
export function Candles() {
  return (
    <div className={styles.candles} aria-hidden="true">
      {CANDLES.map(([left, top, height], i) => (
        <span
          key={left}
          className={styles.candle}
          style={{ left: `${left}%`, top, animationDelay: `${(i % 4) * -1.3}s` }}
        >
          <span className={styles.glow} />
          <span className={styles.flame} style={{ animationDelay: `${(i % 3) * -0.4}s` }} />
          <span className={styles.wax} style={{ height }} />
        </span>
      ))}
    </div>
  );
}

/** A red wax seal stamped with Norn's star. */
export function WaxSeal({ size = 56, className }: { size?: number; className?: string }) {
  return (
    <svg className={`${styles.seal} ${className ?? ""}`} width={size} height={size} viewBox="0 0 54 54" aria-hidden="true">
      <path
        d="M27 2C35 4 39 1 44 7C50 12 47 18 51 25C54 32 49 37 46 43C41 50 35 48 28 52C20 54 16 49 10 45C4 40 6 34 3 27C1 19 6 15 9 9C14 3 20 4 27 2Z"
        fill="#8e2a22"
      />
      <circle cx="27" cy="27" r="16" fill="none" stroke="#6b1d17" strokeWidth="1.6" />
      <circle cx="27" cy="27" r="13" fill="none" stroke="#6b1d17" strokeWidth="0.6" strokeDasharray="1 1.4" />
      <path d="M27 14L29.6 24.4L40 27L29.6 29.6L27 40L24.4 29.6L14 27L24.4 24.4Z" fill="#c4544a" />
    </svg>
  );
}
