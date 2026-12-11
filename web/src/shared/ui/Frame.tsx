import type { CSSProperties, ReactNode } from "react";
import styles from "./Frame.module.css";

type FrameProps = {
  children: ReactNode;
  /** Small chamfer for cards and buttons; large (default) for panels and columns. */
  size?: "small" | "large";
  /**
   * "plain": one thin line (cards, simple panels).
   * "ornate": the menu-box look, with a silver outer line, a dark gap, a faint inner line,
   * and knotwork in each corner (top bar, columns, dialogs).
   */
  variant?: "plain" | "ornate";
  /** Corner ornaments. On by default for "ornate". */
  knots?: boolean;
  /** Border colour (defaults to Iron, or silver for ornate). */
  color?: string;
  /** Fill colour (defaults to Slate). */
  fill?: string;
  className?: string;
};

/** The chamfered panel that gives Norn its look. Every framed surface uses this. */
export function Frame({ children, size = "large", variant = "plain", knots, color, fill, className }: FrameProps) {
  const ornate = variant === "ornate";
  const showKnots = knots ?? ornate;
  const vars = {
    ...(color ? { "--frame-color": color } : {}),
    ...(fill ? { "--frame-fill": fill } : {}),
  } as CSSProperties;

  const wrapClass = [
    styles.wrap,
    size === "small" && styles.small,
    ornate && styles.ornate,
    showKnots && styles.knots,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={wrapClass} style={vars}>
      <div className={styles.outer}>
        {ornate ? (
          <div className={styles.gap}>
            <div className={styles.innerLine}>
              <div className={styles.inner}>{children}</div>
            </div>
          </div>
        ) : (
          <div className={styles.inner}>{children}</div>
        )}
      </div>
      {showKnots &&
        (["tl", "tr", "bl", "br"] as const).map((corner) =>
          ornate ? <KnotworkCorner key={corner} corner={corner} /> : <DiamondCorner key={corner} corner={corner} />,
        )}
    </div>
  );
}

type Corner = "tl" | "tr" | "bl" | "br";

/** The simple diamond-in-diamond corner for plain frames. */
function DiamondCorner({ corner }: { corner: Corner }) {
  return (
    <svg
      className={`${styles.knot} ${styles[corner]}`}
      viewBox="0 0 18 18"
      fill="var(--color-abyss)"
      stroke="var(--color-silver)"
      strokeWidth="1.2"
      aria-hidden="true"
    >
      <path d="M9 1L17 9L9 17L1 9Z" />
      <path d="M9 5L13 9L9 13L5 9Z" />
    </svg>
  );
}

/**
 * Original interlaced corner knot for ornate frames: a diamond woven through a square,
 * with a bright centre. Drawn for Norn; not traced from any game.
 */
function KnotworkCorner({ corner }: { corner: Corner }) {
  return (
    <svg
      className={`${styles.knotwork} ${styles[corner]}`}
      viewBox="0 0 26 26"
      fill="none"
      stroke="var(--color-silver-line)"
      strokeWidth="1.2"
      aria-hidden="true"
    >
      <path d="M13 1.5L24.5 13L13 24.5L1.5 13Z" fill="var(--color-abyss)" />
      <rect x="7.5" y="7.5" width="11" height="11" stroke="var(--color-bone)" />
      {/* Breaks in the diamond where the square passes "over" it give the woven look. */}
      <path d="M13 5L21 13L13 21L5 13Z" strokeDasharray="5.2 2.2" strokeDashoffset="1.6" />
      <circle cx="13" cy="13" r="1.6" fill="var(--color-white)" stroke="none" />
    </svg>
  );
}
