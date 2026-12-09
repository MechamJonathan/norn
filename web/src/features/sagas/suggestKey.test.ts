import { describe, expect, it } from "vitest";
import { suggestKey } from "./NewSagaDialog";

describe("suggestKey (FR-SAGA-01)", () => {
  it.each([
    ["Job search", "JS"],
    ["Home", "HOME"],
    ["Master's thesis research", "MTR"],
    ["  ", ""],
    ["Build Norn the kanban app", "BNTKA"],
  ])("%s → %s", (name, expected) => {
    expect(suggestKey(name)).toBe(expected);
  });
});
