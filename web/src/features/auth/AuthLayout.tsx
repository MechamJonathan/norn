import type { ReactNode } from "react";
import { Frame } from "../../shared/ui/Frame";
import { Logo } from "../../shared/ui/Logo";
import { RUNES } from "../../shared/ui/runes";
import styles from "./AuthPage.module.css";

/** The sign-in screen's shell from the design board: wordmark, rune backdrop, framed panel. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.page}>
      <div className={styles.backdrop} aria-hidden="true">
        <span>{RUNES.urd}</span>
        <span>{RUNES.verdandi}</span>
        <span>{RUNES.skuld}</span>
      </div>
      <div className={styles.brand}>
        <Logo size={64} />
        <h1 className={styles.wordmark}>Norn</h1>
        <p className={styles.tagline}>What has been, what is, what shall be.</p>
      </div>
      <Frame variant="ornate" className={styles.panel}>
        {children}
      </Frame>
    </div>
  );
}
