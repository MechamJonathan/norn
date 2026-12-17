import { useLocation } from "react-router";
import styles from "./slideIn.module.css";

/** Which way the new view should slide in, set on the link that switches views (e.g. the top bar's arrows). */
export type Slide = "fromLeft" | "fromRight";

/** A class that slides this view in from the side its link pointed to, or "" when it was reached another way. */
export function useSlideIn(): string {
  const { state } = useLocation() as { state: { slide?: Slide } | null };
  return state?.slide ? styles[state.slide] ?? "" : "";
}
