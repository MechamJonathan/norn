import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Quest } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { QuestDrawer } from "./QuestDrawer";

const quest: Quest = {
  id: "q1", key: "JOB-1", sagaId: "s1", number: 1, title: "Prep for interview",
  description: "Interview is Tuesday.\nBring portfolio.", status: "skuld", priority: "medium",
  dueDate: null, completedAt: null, createdAt: "2026-12-12T10:00:00Z", updatedAt: "2026-12-12T10:00:00Z", version: "101",
};

function mockApi(q: Quest) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    const body = url.endsWith("/tasks") ? [] : url.endsWith("/log") ? { entries: [], hasMore: false } : q;
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
}

describe("QuestDrawer description / notes", () => {
  it("shows notes as plain text until clicked, then as a text box", async () => {
    mockApi(quest);
    renderWithApp(<QuestDrawer questId="q1" sagaId="s1" onClose={() => {}} />);

    const notes = await screen.findByRole("button", { name: "Description / Notes" });
    expect(notes).toHaveTextContent("Interview is Tuesday.");
    expect(screen.queryByRole("textbox", { name: "Description / Notes" })).not.toBeInTheDocument();

    await userEvent.click(notes);
    const box = screen.getByRole("textbox", { name: "Description / Notes" });
    expect(box).toHaveFocus();
    expect(box).toHaveValue("Interview is Tuesday.\nBring portfolio.");

    await userEvent.type(box, " Arrive early.");
    await userEvent.click(screen.getByRole("textbox", { name: "Title" }));
    expect(screen.getByRole("button", { name: "Description / Notes" })).toHaveTextContent("Arrive early.");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("invites notes when there are none", async () => {
    mockApi({ ...quest, description: null });
    renderWithApp(<QuestDrawer questId="q1" sagaId="s1" onClose={() => {}} />);

    expect(await screen.findByRole("button", { name: "Description / Notes" })).toHaveTextContent("Add notes, links, anything that helps…");
  });
});

describe("QuestDrawer saving (NFR-DATA-01)", () => {
  it("sends the version it shows, and catches up if the Quest changed somewhere else", async () => {
    const newer: Quest = { ...quest, title: "Prep for the onsite", version: "205", updatedAt: "2026-12-12T11:00:00Z" };
    let sentVersion: string | null = null;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/tasks")) return Response.json([]);
      if (url.endsWith("/log")) return Response.json({ entries: [], hasMore: false });
      if (init?.method === "PATCH") {
        sentVersion = new Headers(init.headers).get("If-Match");
        return new Response(JSON.stringify({ title: "This Quest was changed somewhere else.", status: 412, quest: newer }), {
          status: 412,
          headers: { "content-type": "application/problem+json" },
        });
      }
      return Response.json(quest);
    });
    const user = userEvent.setup();
    renderWithApp(<QuestDrawer questId="q1" sagaId="s1" onClose={() => {}} />);

    const title = await screen.findByRole("textbox", { name: "Title" });
    await user.clear(title);
    await user.type(title, "My edit");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Changed somewhere else")).toBeInTheDocument();
    expect(sentVersion).toBe('"101"');
    expect(await screen.findByDisplayValue("Prep for the onsite")).toBeInTheDocument();   // the latest version
  });
});
