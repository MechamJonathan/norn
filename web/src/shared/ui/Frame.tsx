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
        <div className={styles.inner}>{children}</div>
      </div>
      {knots && (["tl", "tr", "bl", "br"] as const).map((corner) => <Knot key={corner} corner={corner} />)}
    </div>
  );
}

function Knot({ corner }: { corner: "tl" | "tr" | "bl" | "br" }) {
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
