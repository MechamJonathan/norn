import { describe, expect, it } from "vitest";
import type { BoardCard } from "../../shared/api/types";
import { place } from "./place";

const card = (id: string) => ({ id }) as BoardCard;
const order = (cards: BoardCard[]) => cards.map((c) => c.id).join("");
const column = [..."ABCD"].map(card);

describe("place", () => {
  it("lands right after the card above, even with hidden cards before the one below (FR-FILTER-01)", () => {
    // Only A and D are on screen, and X was dropped between them.
    expect(order(place(column, card("X"), "A", "D"))).toBe("AXBCD");
  });

  it("lands right before the card below at the top of what's shown", () => {
    expect(order(place(column, card("X"), null, "C"))).toBe("ABXCD");
  });

  it("goes last with no neighbours, as on the server", () => {
    expect(order(place(column, card("X"), null, null))).toBe("ABCDX");
    expect(order(place([], card("X"), null, null))).toBe("X");
  });

  it("moves a card that's already in the column, without leaving a copy", () => {
    expect(order(place(column, card("D"), "A", "B"))).toBe("ADBC");
  });
});
