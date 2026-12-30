import { createContext, useContext, useEffect, useId } from "react";

/** Tells the Quest window that one of its parts has (or no longer has) something typed but not saved. */
export type ReportUnsaved = (part: string, unsaved: boolean) => void;

export const UnsavedContext = createContext<ReportUnsaved>(() => {});

/** Each part of the Quest window that takes typing calls this, so closing the window asks first (NFR-DATA-03). */
export function useUnsaved(unsaved: boolean) {
  const part = useId();
  const report = useContext(UnsavedContext);
  useEffect(() => {
    report(part, unsaved);
    return () => report(part, false);
  }, [report, part, unsaved]);
}
