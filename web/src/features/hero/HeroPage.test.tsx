import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Hero } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { HeroPage } from "./HeroPage";

function mockHero(hero: Hero) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const body = String(input).endsWith("/hero") ? hero : null;
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
}

const wanderer: Hero = {
  level: 7, rank: "Wanderer", stage: 5, questsCompleted: 21, sagasCompleted: 1,
  xp: 260, levelXp: 225, nextLevelXp: 280,
};

describe("HeroPage (FR-HERO-01)", () => {
  it("shows the hero's level, rank, totals and progress to the next level", async () => {
    mockHero(wanderer);
    renderWithApp(<HeroPage />, { route: "/hero" });

    expect(await screen.findByRole("heading", { level: 1, name: "Wanderer" })).toBeInTheDocument();
    expect(screen.getByText("Lv. 7")).toBeInTheDocument();
    expect(screen.getByText("21 Quests · 1 Saga completed")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Level 7 hero, Wanderer" })).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: "Progress to Lv. 8" });
    expect(bar).toHaveAttribute("aria-valuetext", "35 of 55 XP to level 8");
  });

  it("lists every rank, marking reached, current and locked ones", async () => {
    mockHero(wanderer);
    renderWithApp(<HeroPage />, { route: "/hero" });

    const ranks = within(await screen.findByRole("list")).getAllByRole("listitem");
    expect(ranks).toHaveLength(11);
    expect(ranks[0]).toHaveTextContent("Novice");
    expect(ranks[0]).toHaveTextContent("reached");
    expect(ranks[1]).toHaveTextContent("Wanderer");
    expect(ranks[1]).toHaveAttribute("aria-current", "step");
    expect(ranks[2]).toHaveTextContent("Explorer");
    expect(ranks[2]).toHaveTextContent("locked");
    expect(ranks[10]).toHaveTextContent("Norse God");
  });

  it("says Max level at level 50", async () => {
    mockHero({ ...wanderer, level: 50, rank: "Norse God", stage: 50, xp: 7300, levelXp: 7105, nextLevelXp: null });
    renderWithApp(<HeroPage />, { route: "/hero" });

    expect(await screen.findByText("Max level")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Max level" })).toHaveAttribute("aria-valuetext", "Level 50, the highest level");
  });
});
