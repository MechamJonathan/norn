import { describe, expect, it } from "vitest";
import { norseDate } from "./norseWeekday";

describe("norseDate (FR-TODAY-06)", () => {
  it("names Thursday Þórsdagr", () => {
    // 2026-12-10 18:00 UTC is Thursday afternoon in Denver.
    expect(norseDate(new Date("2026-12-10T18:00:00Z"), "America/Denver")).toEqual({
      norse: "Þórsdagr",
      plain: "Thursday, December 10",
    });
  });

  it("uses the member's timezone, not UTC", () => {
    // 2026-12-11 05:30 UTC is already Friday in UTC, but still Thursday 22:30 in Denver.
    const moment = new Date("2026-12-11T05:30:00Z");
    expect(norseDate(moment, "America/Denver").norse).toBe("Þórsdagr");
    expect(norseDate(moment, "UTC").norse).toBe("Frjádagr");
  });

  it("covers the whole week", () => {
    const names = Array.from({ length: 7 }, (_, i) => norseDate(new Date(Date.UTC(2026, 11, 6 + i, 12)), "UTC").norse);
    expect(names).toEqual(["Sunnudagr", "Mánadagr", "Týsdagr", "Óðinsdagr", "Þórsdagr", "Frjádagr", "Laugardagr"]);
  });
});
