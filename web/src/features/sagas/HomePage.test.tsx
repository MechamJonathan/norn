import { screen } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithApp } from "../../test/render";
import { HomePage } from "./HomePage";
import { rememberSaga } from "./lastSaga";

const saga = (key: string) => ({ id: key, key, name: key, color: "#8ec5e8" });

function Address() {
  return <p>at {useLocation().pathname}</p>;
}

function renderAt(route: string, sagas: ReturnType<typeof saga>[]) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json(sagas));
  renderWithApp(
    <Routes>
      <Route path="/" element={<HomePage opens="today" />} />
      <Route path="/board" element={<HomePage opens="board" />} />
      <Route path="*" element={<Address />} />
    </Routes>,
    { route },
  );
}

afterEach(() => localStorage.clear());

describe("HomePage", () => {
  it("opens Norn on Today (FR-TODAY-04)", async () => {
    renderAt("/", [saga("JOB")]);
    expect(await screen.findByText("at /today")).toBeInTheDocument();
  });

  it("opens the board of the Saga used last (FR-SAGA-02)", async () => {
    rememberSaga("THES");
    renderAt("/board", [saga("JOB"), saga("THES")]);
    expect(await screen.findByText("at /s/THES/board")).toBeInTheDocument();
  });

  it.each(["/", "/board"])("invites a member with no Sagas to create one, from %s (FR-AUTH-01)", async (route) => {
    renderAt(route, []);
    expect(await screen.findByRole("button", { name: "Create your first Saga" })).toBeInTheDocument();
  });
});
