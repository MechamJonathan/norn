import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Saga } from "../shared/api/types";
import { renderWithApp } from "../test/render";
import { TopBar } from "./TopBar";

const saga: Saga = { id: "saga-1", key: "JOB", name: "Job search", color: "#8ec5e8", completedAt: null };

function renderViews(route: string) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
    Response.json(String(input).endsWith("/sagas") ? [saga] : { displayName: "Test Member", email: "t@example.com" }));
  return renderWithApp(
    <Routes>
      <Route path="/s/:sagaKey/board" element={<TopBar currentSaga={saga} section="Board" />} />
      <Route path="/s/:sagaKey/backlog" element={<TopBar currentSaga={saga} section="Backlog" />} />
    </Routes>,
    { route },
  );
}

describe("TopBar view arrows (FR-BACKLOG-01)", () => {
  beforeEach(() => localStorage.clear());

  it("switches from the Board to the Backlog and back with the arrows", async () => {
    const user = userEvent.setup();
    renderViews("/s/JOB/board");
    expect(screen.getByText("Board", { selector: "[aria-current=page]" })).toBeInTheDocument();

    const [prev, next] = screen.getAllByRole("link", { name: "Backlog" });
    expect(prev).toHaveAttribute("href", "/s/JOB/backlog");
    await user.click(next!);
    expect(screen.getByText("Backlog", { selector: "[aria-current=page]" })).toBeInTheDocument();

    await user.click(screen.getAllByRole("link", { name: "Board" })[0]!);
    expect(screen.getByText("Board", { selector: "[aria-current=page]" })).toBeInTheDocument();
  });

  it("stops drawing attention to the arrows once they've been used", async () => {
    const user = userEvent.setup();
    renderViews("/s/JOB/board");
    expect(localStorage.getItem("norn:viewArrowsUsed")).toBeNull();

    await user.click(screen.getAllByRole("link", { name: "Backlog" })[1]!);

    expect(localStorage.getItem("norn:viewArrowsUsed")).toBe("1");
  });
});
