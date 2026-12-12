import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Quest } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { QuestDrawer } from "./QuestDrawer";

const quest: Quest = {
  id: "q1", key: "JOB-1", sagaId: "s1", number: 1, title: "Prep for interview",
  description: "Interview is Tuesday.\nBring portfolio.", status: "skuld", priority: "medium",
  dueDate: null, completedAt: null, createdAt: "2026-12-12T10:00:00Z", updatedAt: "2026-12-12T10:00:00Z",
};

function mockApi(q: Quest) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const body = String(input).endsWith("/tasks") ? [] : q;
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
