import { screen, waitFor } from "@testing-library/react";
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

describe("QuestDrawer description", () => {
  it("shows the description as plain text until clicked, then as a text box", async () => {
    mockApi(quest);
    renderWithApp(<QuestDrawer questId="q1" onClose={() => {}} />);

    const description = await screen.findByRole("button", { name: "Description" });
    expect(description).toHaveTextContent("Interview is Tuesday.");
    expect(screen.queryByRole("textbox", { name: "Description" })).not.toBeInTheDocument();

    await userEvent.click(description);
    const box = screen.getByRole("textbox", { name: "Description" });
    expect(box).toHaveFocus();
    expect(box).toHaveValue("Interview is Tuesday.\nBring portfolio.");

    await userEvent.type(box, " Arrive early.");
    await userEvent.click(screen.getByRole("textbox", { name: "Title" }));
    expect(screen.getByRole("button", { name: "Description" })).toHaveTextContent("Arrive early.");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("invites a description when there is none", async () => {
    mockApi({ ...quest, description: null });
    renderWithApp(<QuestDrawer questId="q1" onClose={() => {}} />);

    expect(await screen.findByRole("button", { name: "Description" })).toHaveTextContent("Add details, links, anything that helps…");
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
    renderWithApp(<QuestDrawer questId="q1" onClose={() => {}} />);

    const title = await screen.findByRole("textbox", { name: "Title" });
    await user.clear(title);
    await user.type(title, "My edit");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Changed somewhere else")).toBeInTheDocument();
    expect(sentVersion).toBe('"101"');
    expect(await screen.findByDisplayValue("Prep for the onsite")).toBeInTheDocument();   // the latest version
  });
});

describe("QuestDrawer when the Quest changes in another tab (NFR-DATA-01)", () => {
  const newer: Quest = { ...quest, priority: "low", description: "Moved to Friday.", version: "205", updatedAt: "2026-12-12T11:00:00Z" };

  /** Opens the Quest, lets `act` do something, then comes back to this tab after `newer` was saved in another. */
  async function comeBack(act: (user: ReturnType<typeof userEvent.setup>) => Promise<void>) {
    let current = quest;
    const sentVersions: (string | null)[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method === "PATCH") {
        sentVersions.push(new Headers(init.headers).get("If-Match"));
        return Response.json({ title: "This Quest was changed somewhere else.", quest: newer }, { status: 412 });
      }
      return Response.json(url.endsWith("/tasks") ? [] : url.endsWith("/log") ? { entries: [], hasMore: false } : current);
    });
    const user = userEvent.setup();
    renderWithApp(<QuestDrawer questId="q1" onClose={() => {}} />);
    await screen.findByRole("textbox", { name: "Title" });
    await act(user);
    current = newer;
    const asked = vi.mocked(fetch).mock.calls.length;
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(asked));
    return { user, sentVersions };
  }

  it("shows the change when nothing was being edited", async () => {
    await comeBack(async () => {});
    expect(await screen.findByText("Moved to Friday.")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Priority" })).toHaveValue("low");
  });

  it("keeps an edit being made, and says why it can't be saved", async () => {
    const { user, sentVersions } = await comeBack((user) => user.type(screen.getByRole("textbox", { name: "Title" }), "!"));
    await new Promise((resolve) => setTimeout(resolve, 50));   // time for the newer version to arrive
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Prep for interview!");

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Changed somewhere else")).toBeInTheDocument();
    expect(sentVersions).toEqual(['"101"']);   // the version the edit was based on, so nothing is overwritten
    expect(await screen.findByText("Moved to Friday.")).toBeInTheDocument();
  });
});

/** The Quest loads, but every change to it fails with `answer` (or no answer at all). */
function mockRefusals(answer: () => Response | Promise<never>) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (init?.method && init.method !== "GET") return answer();
    const url = String(input);
    return Response.json(url.endsWith("/tasks") ? [] : url.endsWith("/log") ? { entries: [], hasMore: false } : quest);
  });
}
const noNetwork = () => Promise.reject(new TypeError("Failed to fetch"));

describe("QuestDrawer when a change can't be saved (NFR-DATA-03)", () => {
  it.each([
    ["there's no connection", noNetwork, "Couldn't save. Your changes are still here, so you can try again."],
    ["the server has an error", () => new Response(null, { status: 502 }), "Couldn't save. Your changes are still here, so you can try again."],
    ["the Quest was deleted", () => new Response(null, { status: 404 }), "This Quest was deleted somewhere else, so it can't be saved."],
  ])("says so when %s, and keeps what was typed", async (_, answer, message) => {
    mockRefusals(answer);
    const user = userEvent.setup();
    renderWithApp(<QuestDrawer questId="q1" onClose={() => {}} />);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "!");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Prep for interview!");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("shows a problem with one field once, at that field", async () => {
    mockRefusals(() => Response.json({ title: "Invalid", errors: { title: ["Give the Quest a title."] } }, { status: 422 }));
    const user = userEvent.setup();
    renderWithApp(<QuestDrawer questId="q1" onClose={() => {}} />);

    await user.clear(await screen.findByRole("textbox", { name: "Title" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Give the Quest a title.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says so for a new Task and a new note too", async () => {
    mockRefusals(noNetwork);
    const user = userEvent.setup();
    renderWithApp(<QuestDrawer questId="q1" onClose={() => {}} />);

    await user.type(await screen.findByRole("textbox", { name: "Add a Task" }), "Pack bag{Enter}");
    expect(await screen.findByText("Couldn't add the Task. Try again.")).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Add a note" }), "Called them");
    await user.click(screen.getByRole("button", { name: "Add note" }));
    expect(await screen.findByText("Couldn't save the note. Try again.")).toBeInTheDocument();
  });
});

describe("closing the Quest window", () => {
  it("closes straight away when nothing was typed", async () => {
    mockApi(quest);
    const onClose = vi.fn();
    renderWithApp(<QuestDrawer questId="q1" onClose={onClose} />);

    await screen.findByRole("textbox", { name: "Title" });
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each([
    ["Title", "Add a Task"],
    ["Add a Task", "Title"],
    ["Add a note", "Title"],
  ])("asks first when %s has something unsaved", async (field, elsewhere) => {
    mockApi(quest);
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderWithApp(<QuestDrawer questId="q1" onClose={onClose} />);

    await user.type(await screen.findByRole("textbox", { name: field }), "abc");
    const typed = screen.getByRole<HTMLInputElement>("textbox", { name: field }).value;
    await user.click(screen.getByRole("textbox", { name: elsewhere }));
    await user.keyboard("{Escape}");

    expect(await screen.findByRole("alertdialog", { name: "Discard changes?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Keep editing" })).toHaveFocus();
    await user.keyboard("{Escape}");   // the safe answer
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: field })).toHaveValue(typed);

    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(await screen.findByRole("button", { name: "Discard" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("doesn't ask about an edit that was undone", async () => {
    mockApi(quest);
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderWithApp(<QuestDrawer questId="q1" onClose={onClose} />);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "a{Backspace}");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
