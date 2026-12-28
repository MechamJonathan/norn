/** The time zone this browser is set to, e.g. "America/Denver". */
export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** "America/Argentina/Buenos_Aires" → "Argentina / Buenos Aires"; the region is the group's heading. */
export function timeZoneName(zone: string): string {
  const [region, ...place] = zone.replaceAll("_", " ").split("/");
  return place.length > 0 ? place.join(" / ") : region!;
}

/**
 * Every time zone this browser knows, grouped by region. `also` adds ones that must be on the list even if the
 * browser leaves them out, such as the saved one: browsers list one name per zone, and never plain "UTC".
 */
export function timeZoneGroups(...also: string[]): { region: string; zones: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const zone of [...new Set([...Intl.supportedValuesOf("timeZone"), ...also, "UTC"])].sort()) {
    const region = zone.includes("/") ? zone.split("/")[0]! : "Other";
    groups.set(region, [...(groups.get(region) ?? []), zone]);
  }
  return [...groups].map(([region, zones]) => ({ region, zones }));
}

/** "Monday 6:41 AM" in that time zone, to check it's the right one. */
export function timeIn(timeZone: string, now: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", hour: "numeric", minute: "2-digit" }).format(now);
}
