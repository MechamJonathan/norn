import { useCallback } from "react";
import { useSearchParams } from "react-router";

/** Which Quest is open, from `?q=` in the address, and how to change it. Leaves the rest of the address (filters) alone. */
export function useOpenQuest(): [string | null, (id: string | null) => void] {
  const [params, setParams] = useSearchParams();
  const open = useCallback((id: string | null) => {
    setParams((prev) => {
      const params = new URLSearchParams(prev);
      if (id) params.set("q", id);
      else params.delete("q");
      return params;
    });
  }, [setParams]);
  return [params.get("q"), open];
}
