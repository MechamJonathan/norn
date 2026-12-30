import { useState } from "react";

/**
 * For a window that isn't opened by a Radix trigger: when it closes, the focus goes back to where it was when the
 * window opened (NFR-A11Y-02). Call it in a component that's mounted with the window, and pass the result to
 * `onCloseAutoFocus`.
 */
export function useReturnFocus() {
  const [cameFrom] = useState(() => document.activeElement);
  return (event: Event) => {
    event.preventDefault();
    if (cameFrom instanceof HTMLElement) cameFrom.focus();
  };
}
