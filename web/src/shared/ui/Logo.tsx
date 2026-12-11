/** Norn's mark: three threads (the Norns weaving fate) inside a diamond. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" fill="none" strokeWidth="2" aria-hidden="true">
      <path d="M22 2 L42 22 L22 42 L2 22 Z" stroke="var(--color-iron)" />
      <path d="M15 10 C15 20 29 24 29 34" stroke="var(--color-bone)" />
      <path d="M29 10 C29 20 15 24 15 34" stroke="var(--color-bone)" />
      <path d="M22 8 V36" stroke="var(--color-white)" />
    </svg>
  );
}
