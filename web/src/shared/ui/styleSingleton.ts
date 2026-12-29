import { useEffect } from "react";

/**
 * Stands in for the `react-style-singleton` package (see vite.config.ts). Radix uses it to stop the page scrolling
 * behind an open window or menu. The original adds a <style> element, which our Content-Security-Policy blocks in
 * production (design §8.6). A style sheet made in code does the same job and is allowed.
 */
export function styleSingleton() {
  let sheet: CSSStyleSheet | null = null;
  let users = 0;

  return function Style({ styles }: { styles: string }) {
    useEffect(() => {
      if (users++ === 0) {
        sheet = new CSSStyleSheet();
        sheet.replaceSync(styles);
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      }
      return () => {
        if (--users === 0) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
      };
    }, [styles]);
    return null;
  };
}
