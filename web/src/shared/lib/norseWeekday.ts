// FR-TODAY-06: today's date with its Old Norse weekday name, in the member's own timezone.

const NORSE = ["Sunnudagr", "Mánadagr", "Týsdagr", "Óðinsdagr", "Þórsdagr", "Frjádagr", "Laugardagr"] as const;
const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export type NorseDate = {
  /** "Þórsdagr" */
  norse: string;
  /** "Thursday, December 10" */
  plain: string;
};

/**
 * What day it is for someone in `timeZone` at moment `now` (design §10: the member's
 * saved timezone decides "today", not the device's).
 */
export function norseDate(now: Date, timeZone: string): NorseDate {
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now);
  const plain = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", month: "long", day: "numeric" }).format(now);
  return { norse: NORSE[WEEKDAY_INDEX[weekday] ?? 0]!, plain };
}
