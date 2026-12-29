import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "../../app/AppShell";
import type { Saga } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { rememberSaga } from "../sagas/lastSaga";

const job: Saga = { id: "saga-1", key: "JOB", name: "Job search", color: "#8ec5e8", completedAt: null };
const thesis: Saga = { id: "saga-2", key: "THES", name: "Thesis", color: "#8ec5e8", completedAt: null };

/** A small server: lists and creates Sagas, and creates Quests numbered from 1. `failing` makes adding Quests fail. */
function mockApi(sagas: Saga[], { failing = false } = {}) {
  const added: { url: string; body: { title: string; status: string } }[] = [];
  const server = { failing };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url.endsWith("/quests") && init?.method === "POST") {
      if (server.failing) return Response.json({ title: "Server error" }, { status: 500 });
      added.push({ url, body });
      const saga = sagas.find((s) => url.includes(s.id))!;
      return Response.json({ id: `q${added.length}`, key: `${saga.key}-${added.length}`, sagaId: saga.id, ...body }, { status: 201 });
    }
    if (url.endsWith("/sagas") && init?.method === "POST") {
      const saga = { ...body, id: "new-saga", color: "#8ec5e8", completedAt: null };
      sagas = [...sagas, saga];
      return Response.json(saga, { status: 201 });
    }
    if (url.endsWith("/sagas")) return Response.json(sagas);
    return Response.json(null);
  });
  return { added, server };
}

function Page() {
  const { pathname, search } = useLocation();
  return (
    <>
      <p>at {pathname}{search}</p>
      <label>Notes <input /></label>
    </>
  );
}

function renderShell() {
  renderWithApp(
    <Routes>
      <Route element={<AppShell />}>
        <Route path="*" element={<Page />} />
      </Route>
    </Routes>,
    { route: "/hero" },
  );
  return userEvent.setup();
}

const field = () => screen.findByRole("textbox", { name: "Quest" });

afterEach(() => localStorage.clear());

describe("Quick add", () => {
  it("opens with Q or its button, ready to type (FR-QUICK-01)", async () => {
    mockApi([job]);
    const user = renderShell();

    await user.keyboard("q");
    expect(await field()).toHaveFocus();
    expect(await field()).toHaveValue("");   // the Q itself isn't typed

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const button = screen.getByRole("button", { name: "Quick add" });
    await user.click(button);
    expect(await field()).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(button).toHaveFocus());
  });

  it("ignores Q while typing, or with a modifier key (FR-QUICK-01)", async () => {
    mockApi([job]);
    const user = renderShell();

    await user.keyboard("{Control>}q{/Control}{Meta>}q{/Meta}");
    await user.type(screen.getByRole("textbox", { name: "Notes" }), "quest");

    expect(screen.getByRole("textbox", { name: "Notes" })).toHaveValue("quest");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("adds to the Backlog of the Saga used last, and stays open for the next one (FR-QUICK-02)", async () => {
    rememberSaga("THES");
    const { added } = mockApi([job, thesis]);
    const user = renderShell();
    await user.keyboard("q");
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Saga" })).toHaveDisplayValue("Thesis"));

    await user.type(await field(), "Book the defense room{Enter}");

    expect(await screen.findByRole("link", { name: "THES-1 · Book the defense room" })).toHaveAttribute("href", "/s/THES/backlog?q=q1");
    expect(await field()).toHaveValue("");
    expect(await field()).toHaveFocus();

    await user.keyboard("Email my advisor{Enter}");
    expect(await screen.findByRole("link", { name: "THES-2 · Email my advisor" })).toBeInTheDocument();
    expect(added).toEqual([
      { url: "/api/v1/sagas/saga-2/quests", body: { title: "Book the defense room", status: "backlog" } },
      { url: "/api/v1/sagas/saga-2/quests", body: { title: "Email my advisor", status: "backlog" } },
    ]);
  });

  it("can add somewhere else, and its link opens the Quest there (FR-QUICK-02)", async () => {
    const { added } = mockApi([job, thesis]);
    const user = renderShell();
    await user.keyboard("q");

    await screen.findByRole("option", { name: "Thesis" });
    await user.selectOptions(screen.getByRole("combobox", { name: "Saga" }), "Thesis");
    await user.selectOptions(screen.getByRole("combobox", { name: "Add to" }), "Verdandi · In progress");
    await user.type(await field(), "Write chapter 2{Enter}");
    await user.click(await screen.findByRole("link", { name: "THES-1 · Write chapter 2" }));

    expect(added).toEqual([{ url: "/api/v1/sagas/saga-2/quests", body: { title: "Write chapter 2", status: "verdandi" } }]);
    expect(screen.getByText("at /s/THES/board?q=q1")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks someone with no Sagas to name their first, then carries on (FR-QUICK-02)", async () => {
    const { added } = mockApi([]);
    const user = renderShell();
    await screen.findByText("at /hero");
    await user.keyboard("q");

    expect(await screen.findByRole("dialog", { name: "New Saga" })).toHaveTextContent("Name your first one");
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Home{Enter}");
    await user.type(await field(), "Fix the tap{Enter}");

    expect(await screen.findByRole("link", { name: "HOME-1 · Fix the tap" })).toBeInTheDocument();
    expect(added[0]!.url).toBe("/api/v1/sagas/new-saga/quests");
  });

  it("never loses what was typed: not when saving fails, nor when closed by accident", async () => {
    const { server } = mockApi([job], { failing: true });
    const user = renderShell();
    await user.keyboard("q");
    await screen.findByRole("option", { name: "Job search" });

    await user.type(await field(), "Call the bank{Enter}");
    expect(await screen.findByText("Couldn't add “Call the bank”. Try again.")).toBeInTheDocument();
    expect(await field()).toHaveValue("Call the bank");

    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Quick add" }));
    expect(await field()).toHaveValue("Call the bank");

    server.failing = false;
    await user.type(await field(), "{Enter}");
    expect(await screen.findByRole("link", { name: "JOB-1 · Call the bank" })).toBeInTheDocument();
  });
});
