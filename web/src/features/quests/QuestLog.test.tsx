import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe as group, expect, it, vi } from "vitest";
import type { LogEntry } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { QuestLog } from "./QuestLog";
import { describe } from "./questLogText";

const entry = (kind: LogEntry["kind"], data: LogEntry["data"], extra: Partial<LogEntry> = {}): LogEntry =>
  ({ id: `e-${Math.random()}`, kind, data, body: null, at: "2026-12-18T20:05:00Z", editedAt: null, ...extra });

group("Quest Log wording (FR-QUEST-13)", () => {
  it.each([
    [entry("created", { to: "backlog" }), "Created in the Backlog"],
    [entry("created", { to: "skuld" }), "Created in Skuld"],
    [entry("moved", { from: "skuld", to: "verdandi" }), "Moved from Skuld to Verdandi"],
    [entry("moved", { from: "skuld", to: "backlog" }), "Sent to the Backlog"],
    [entry("moved", { from: "backlog", to: "skuld" }), "Committed to Skuld"],
    [entry("moved", { from: "verdandi", to: "urd" }), "Completed: moved from Verdandi to Urd"],
    [entry("moved", { from: "urd", to: "skuld" }), "Reopened: moved from Urd to Skuld"],
    [entry("edited", { field: "title", from: "Apply", to: "Apply to Acme" }), "Title changed from “Apply” to “Apply to Acme”"],
    [entry("edited", { field: "priority", from: "medium", to: "urgent" }), "Priority changed from Medium to Urgent"],
    [entry("edited", { field: "dueDate", from: null, to: "2026-12-31" }), "Due date set to Dec 31"],
    [entry("edited", { field: "dueDate", from: "2026-12-30", to: "2026-12-31" }), "Due date changed from Dec 30 to Dec 31"],
    [entry("edited", { field: "dueDate", from: "2026-12-31", to: null }), "Due date cleared (was Dec 31)"],
    [entry("edited", { field: "description" }), "Description edited"],
    [entry("task", { action: "added", title: "Research" }), "Task added: “Research”"],
    [entry("task", { action: "checked", title: "Research" }), "Task done: “Research”"],
    [entry("task", { action: "unchecked", title: "Research" }), "Task reopened: “Research”"],
    [entry("task", { action: "deleted", title: "Research" }), "Task deleted: “Research”"],
  ])("%#: says what happened", (e, text) => {
    expect(describe(e)).toBe(text);
  });
});

/** An in-memory log for Quest q1, 60 entries long when `long` is set. Records every call. */
function mockLogApi({ long = false } = {}) {
  let entries: LogEntry[] = [
    entry("moved", { from: "skuld", to: "verdandi" }, { id: "e3", at: "2026-12-18T20:05:00Z" }),
    entry("note", null, { id: "e2", body: "Recruiter said Friday.", at: "2026-12-18T19:00:00Z" }),
    entry("created", { to: "skuld" }, { id: "e1", at: "2026-12-17T15:30:00Z" }),
  ];
  if (long) entries = Array.from({ length: 60 }, (_, i) => entry("edited", { field: "description" }, { id: `d${60 - i}` }));
  const json = (body: unknown, status = 200) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.endsWith("/auth/me")) return json({ id: "m1", email: "a@example.com", displayName: "A", timeZone: "America/Denver" });
    if (url.includes("/quests/q1/log") && method === "GET") {
      const before = new URL(url, "http://x").searchParams.get("before");
      const from = before ? entries.findIndex((e) => e.id === before) + 1 : 0;
      return json({ entries: entries.slice(from, from + 50), hasMore: entries.length > from + 50 });
    }
    if (url.endsWith("/quests/q1/log") && method === "POST") {
      if (body.body.length > 20) return json({ title: "Invalid", status: 400, errors: { body: ["A note can be at most 2,000 characters."] } }, 400);
      const note = entry("note", null, { id: `n${entries.length}`, body: body.body, at: "2026-12-18T21:00:00Z" });
      entries = [note, ...entries];
      return json(note, 201);
    }
    const match = url.match(/\/log\/(\w+)$/);
    if (match && method === "PATCH") {
      entries = entries.map((e) => (e.id === match[1] ? { ...e, body: body.body, editedAt: "2026-12-18T21:10:00Z" } : e));
      return json(entries.find((e) => e.id === match[1]));
    }
    if (match && method === "DELETE") {
      entries = entries.filter((e) => e.id !== match[1]);
      return new Response(null, { status: 204 });
    }
    return json({});
  });
  const calls = (method: string) => fetch.mock.calls.filter(([, init]) => (init?.method ?? "GET") === method);
  return { calls };
}

const rows = () => within(screen.getByRole("list")).getAllByRole("listitem").map((li) => li.textContent);

group("Quest Log (FR-QUEST-13)", () => {
  it("lists entries newest first, at times in the member's time zone", async () => {
    mockLogApi();
    renderWithApp(<QuestLog questId="q1" />);

    expect(await screen.findByText("Moved from Skuld to Verdandi")).toBeInTheDocument();
    expect(rows()).toEqual([
      "Dec 18, 1:05 PMMoved from Skuld to Verdandi",     // 20:05 UTC is 1:05 PM in Denver
      "Dec 18, 12:00 PMRecruiter said Friday.EditDelete",
      "Dec 17, 8:30 AMCreated in Skuld",
    ]);
  });

  it("adds a note, and shows why one is refused", async () => {
    const api = mockLogApi();
    const user = userEvent.setup();
    renderWithApp(<QuestLog questId="q1" />);
    const box = await screen.findByRole("textbox", { name: "Add a note" });

    await user.type(box, "Interview Monday");
    await user.click(screen.getByRole("button", { name: "Add note" }));

    expect(await screen.findByText("Interview Monday")).toBeInTheDocument();
    expect(box).toHaveValue("");
    expect(JSON.parse(String(api.calls("POST")[0]![1]!.body))).toEqual({ body: "Interview Monday" });

    await user.type(box, "This note is far too long for the test{Control>}{Enter}{/Control}");
    expect(await screen.findByText("A note can be at most 2,000 characters.")).toBeInTheDocument();
    expect(box).toHaveValue("This note is far too long for the test");   // kept, so nothing is lost
  });

  it("edits and deletes a note; automatic entries can't be", async () => {
    const api = mockLogApi();
    const user = userEvent.setup();
    renderWithApp(<QuestLog questId="q1" />);
    await screen.findByText("Recruiter said Friday.");
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(1);   // only the note

    await user.click(screen.getByRole("button", { name: "Edit" }));
    const box = screen.getByRole("textbox", { name: "Edit note" });
    await user.clear(box);
    await user.type(box, "Recruiter said Monday.");
    await user.click(screen.getByRole("button", { name: "Save note" }));
    expect(await screen.findByText("(edited)")).toBeInTheDocument();
    expect(screen.getByText(/Recruiter said Monday\./)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));   // confirm
    await vi.waitFor(() => expect(screen.queryByText(/Recruiter said/)).not.toBeInTheDocument());
    expect(api.calls("DELETE")).toHaveLength(1);
  });

  it("says so when nothing has been recorded yet", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      Response.json(String(input).includes("/log") ? { entries: [], hasMore: false } : { timeZone: "UTC" }));
    renderWithApp(<QuestLog questId="q1" />);

    expect(await screen.findByText(/Nothing recorded yet/)).toBeInTheDocument();
  });

  it("shows 50 entries, then older ones on request", async () => {
    mockLogApi({ long: true });
    const user = userEvent.setup();
    renderWithApp(<QuestLog questId="q1" />);
    await screen.findAllByText("Description edited");
    expect(rows()).toHaveLength(50);

    await user.click(screen.getByRole("button", { name: "Show older entries" }));

    await vi.waitFor(() => expect(rows()).toHaveLength(60));
    expect(screen.queryByRole("button", { name: "Show older entries" })).not.toBeInTheDocument();
  });
});
