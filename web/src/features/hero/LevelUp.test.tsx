import { useQueryClient } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { keys } from "../../shared/api/queries";
import type { Hero } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { LevelUp } from "./LevelUp";

const at = (level: number, stage: number, rank: string): Hero => ({
  character: "male", level, rank, stage, questsCompleted: 0, sagasCompleted: 0, xp: 0, levelXp: 0, nextLevelXp: 100,
});

/** Answers /hero with each value in turn (the last one repeats). */
function mockHeroSequence(...heroes: Hero[]) {
  let call = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    const hero = heroes[Math.min(call++, heroes.length - 1)];
    return new Response(JSON.stringify(hero), { status: 200, headers: { "content-type": "application/json" } });
  });
}

/** Stands in for a Quest move: refreshes the hero like useMoveQuest does. */
function Refresh() {
  const queryClient = useQueryClient();
  return <button onClick={() => queryClient.invalidateQueries({ queryKey: keys.hero })}>refresh</button>;
}

function renderLevelUp() {
  renderWithApp(<><LevelUp /><Refresh /></>);
}

describe("LevelUp (FR-HERO-01)", () => {
  it("stays quiet on first load, then celebrates a level up", async () => {
    mockHeroSequence(at(3, 1, "Peasant"), at(4, 1, "Peasant"));
    renderLevelUp();
    const region = screen.getByRole("status");
    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
    expect(region).toBeEmptyDOMElement();

    await userEvent.click(screen.getByRole("button", { name: "refresh" }));

    expect(await screen.findByText("Level up!")).toBeInTheDocument();
    expect(region).toHaveTextContent("Lv. 4 · Peasant");
  });

  it("announces a new rank when the look changes", async () => {
    mockHeroSequence(at(4, 1, "Peasant"), at(5, 5, "Wanderer"));
    renderLevelUp();
    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByRole("button", { name: "refresh" }));

    expect(await screen.findByText("New rank: Wanderer · Lv. 5")).toBeInTheDocument();
  });

  it("does nothing when the level goes down", async () => {
    mockHeroSequence(at(5, 5, "Wanderer"), at(4, 1, "Peasant"));
    renderLevelUp();
    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByRole("button", { name: "refresh" }));
    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));

    expect(screen.queryByText("Level up!")).not.toBeInTheDocument();
  });
});
