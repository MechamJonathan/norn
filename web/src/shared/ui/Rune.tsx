import type { CSSProperties } from "react";

/** A decorative Elder Futhark rune. Always hidden from screen readers: decoration, never information. */
export function Rune({ glyph, size = 18, color, style }: { glyph: string; size?: number; color?: string; style?: CSSProperties }) {
  return (
    <span aria-hidden="true" style={{ fontFamily: "var(--font-rune)", fontSize: size, lineHeight: 1, color, ...style }}>
      {glyph}
    </span>
  );
}
