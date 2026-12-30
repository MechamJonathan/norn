import { describe, expect, it } from "vitest";
import { formatDay, formatMoment } from "./moments";

describe("moments", () => {
  it("shows the day and time in the member's time zone, not the device's", () => {
    const at = "2026-12-31T03:30:00Z";
    expect(formatDay(at, "UTC")).toBe("Dec 31, 2026");
    expect(formatDay(at, "America/Denver")).toBe("Dec 30, 2026");
    expect(formatMoment(at, "America/Denver").replace(/\s/g, " ")).toBe("Dec 30, 2026, 8:30 PM");
  });
});
