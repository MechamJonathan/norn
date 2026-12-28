import { useEffect, useRef } from "react";

/** Whether a key press belongs to something else: text being typed, or a window or menu that's open. */
function isBusy(target: EventTarget | null) {
  if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select"))) return true;
  return document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null;
}

/** Runs `action` when a single key is pressed anywhere, but never while typing (FR-QUICK-01, FR-KEYS-01). */
export function useShortcut(key: string, action: () => void) {
  const latest = useRef(action);
  useEffect(() => {
    latest.current = action;
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== key || event.repeat || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey || isBusy(event.target)) return;
      event.preventDefault();   // so the key isn't typed into whatever the action focuses
      latest.current();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [key]);
}
