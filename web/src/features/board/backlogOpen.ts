import { useState } from "react";

const OPEN_KEY = "norn:backlogOpen";

function readOpen() {
  try {
    return localStorage.getItem(OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

/** Whether the board's Backlog column is unfolded (FR-BACKLOG-01). Folded by default; remembered in this browser. */
export function useBacklogOpen(): [boolean, () => void] {
  const [open, setOpen] = useState(readOpen);

  function toggle() {
    const next = !open;
    setOpen(next);
    try {
      localStorage.setItem(OPEN_KEY, next ? "1" : "0");
    } catch {
      // Not remembered, but still works for this visit.
    }
  }

  return [open, toggle];
}
