const format = (at: string, timeZone: string, style: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone, ...style }).format(new Date(at));

/** The day something happened, in the member's time zone: "Dec 30, 2026". */
export const formatDay = (at: string, timeZone: string) => format(at, timeZone, { dateStyle: "medium" });

/** The same, with the time: "Dec 30, 2026, 1:34 PM". Joined here, because Safari would write "2026 at 1:34 PM". */
export const formatMoment = (at: string, timeZone: string) => `${formatDay(at, timeZone)}, ${format(at, timeZone, { timeStyle: "short" })}`;
