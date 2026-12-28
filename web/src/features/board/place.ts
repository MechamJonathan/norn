import type { BoardCard } from "../../shared/api/types";

/**
 * Puts `card` where the server will (design §7.4): right after the card above it, else right before the card
 * below it, else last. `cards` is the whole column, so this also holds while filters hide some of it (FR-FILTER-01).
 */
export function place(cards: BoardCard[], card: BoardCard, aboveId: string | null, belowId: string | null): BoardCard[] {
  const others = cards.filter((c) => c.id !== card.id);
  const above = others.findIndex((c) => c.id === aboveId);
  const below = others.findIndex((c) => c.id === belowId);
  const at = above >= 0 ? above + 1 : below >= 0 ? below : others.length;
  return [...others.slice(0, at), card, ...others.slice(at)];
}
