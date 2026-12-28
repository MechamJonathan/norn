import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithApp } from "../test/render";
import { AppShell } from "./AppShell";

function renderAt(route: string) {
  return renderWithApp(
    <Routes>
      <Route element={<AppShell />}>
        <Route path="*" element={<p>page</p>} />
      </Route>
    </Routes>,
    { route },
  );
}

afterEach(() => localStorage.clear());

describe("AppShell tool bar", () => {
  it("lists every tool and marks the current one", () => {
    renderAt("/s/JOB/board");

    const tools = screen.getByRole("navigation", { name: "Tools" });
    expect(screen.getByRole("link", { name: "Today" })).toHaveAttribute("href", "/today");
    expect(tools).toHaveTextContent("Quest Board");
    expect(tools).toHaveTextContent("Sagas");
    expect(screen.getByRole("link", { name: "Hero" })).toHaveAttribute("href", "/hero");
    expect(screen.getByRole("link", { name: "Quest Board" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Sagas" })).not.toHaveAttribute("aria-current");
  });

  it("collapses to icons and remembers it", async () => {
    const user = userEvent.setup();
    renderAt("/sagas");

    await user.click(screen.getByRole("button", { name: "Collapse tool bar" }));

    expect(screen.getByRole("button", { name: "Expand tool bar" })).toHaveAttribute("aria-expanded", "false");
    expect(localStorage.getItem("norn:toolbarCollapsed")).toBe("1");
    // Links keep their names for screen readers even with the words hidden.
    expect(screen.getByRole("link", { name: "Sagas" })).toHaveAttribute("aria-current", "page");
  });

  it("shows your hero at the bottom, linking to the Hero page", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const body = String(input).endsWith("/hero")
        ? { character: "female", level: 12, rank: "Explorer", stage: 10, questsCompleted: 50, sagasCompleted: 0, xp: 500, levelXp: 470, nextLevelXp: 550 }
        : null;
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    });
    renderAt("/s/JOB/board");

    const badge = await screen.findByRole("link", { name: "Lv. 12 Explorer" });
    expect(badge).toHaveAttribute("href", "/hero");
  });
});
