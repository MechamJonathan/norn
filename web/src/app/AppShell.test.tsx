import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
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
});
