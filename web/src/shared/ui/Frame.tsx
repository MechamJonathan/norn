import type { CSSProperties, ReactNode } from "react";
import styles from "./Frame.module.css";

type FrameProps = {
  children: ReactNode;
  /** Small chamfer for cards and buttons; large (default) for panels and columns. */
  size?: "small" | "large";
  /** Adds the diamond "corner knots" used on dialogs and the sign-in panel. */
  knots?: boolean;
  /** Border colour (defaults to Iron). */
  color?: string;
  /** Fill colour (defaults to Slate). */
  fill?: string;
  className?: string;
};

/** The chamfered panel that gives Norn its look. Every framed surface uses this. */
export function Frame({ children, size = "large", knots = false, color, fill, className }: FrameProps) {
  const vars = {
    ...(color ? { "--frame-color": color } : {}),
    ...(fill ? { "--frame-fill": fill } : {}),
  } as CSSProperties;

  const wrapClass = [styles.wrap, size === "small" && styles.small, knots && styles.knots, className]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={wrapClass} style={vars}>
      <div className={styles.outer}>
        {/* Knotted frames (dialogs, the sign-in panel) are parchment in the Candlelit theme. */}
        <div className={styles.inner} data-surface={knots ? "paper" : undefined}>{children}</div>
      </div>
      {knots && (["tl", "tr", "bl", "br"] as const).map((corner) => <Knot key={corner} corner={corner} />)}
    </div>
  );
}

/** A diamond knot (Norse) or a gold star (Candlelit); CSS shows the one for the current theme. */
function Knot({ corner }: { corner: "tl" | "tr" | "bl" | "br" }) {
  return (
    <>
      <svg
        className={`${styles.knot} ${styles.knotNorse} ${styles[corner]}`}
        viewBox="0 0 18 18"
        fill="var(--color-abyss)"
        stroke="var(--color-silver)"
        strokeWidth="1.2"
        aria-hidden="true"
      >
        <path d="M9 1L17 9L9 17L1 9Z" />
        <path d="M9 5L13 9L9 13L5 9Z" />
      </svg>
      <svg className={`${styles.knot} ${styles.knotStar} ${styles[corner]}`} viewBox="0 0 18 18" aria-hidden="true">
        <path d="M9 1L10.8 7.2L17 9L10.8 10.8L9 17L7.2 10.8L1 9L7.2 7.2Z" fill="var(--color-frost)" />
      </svg>
    </>
  );
}
