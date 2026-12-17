import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { QuestTask } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { TaskList } from "./TaskList";

/** A tiny in-memory API for one Quest's Tasks. Records every call; a fresh Response each time. */
function mockTasksApi(initial: QuestTask[]) {
  let tasks = [...initial];
  const json = (body: unknown, status = 200) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.endsWith("/quests/q1/tasks") && method === "GET") return json(tasks);
    if (url.endsWith("/quests/q1/tasks") && method === "POST") {
      const task = { id: `t${tasks.length + 1}`, title: body.title, isDone: false };
      tasks = [...tasks, task];
      return json(task, 201);
    }
    const match = url.match(/\/tasks\/(\w+)$/);
    if (match && method === "PATCH") {
      tasks = tasks.map((t) => (t.id === match[1] ? { ...t, ...body } : t));
      return json(tasks.find((t) => t.id === match[1]));
    }
    if (match && method === "DELETE") {
      tasks = tasks.filter((t) => t.id !== match[1]);
      return new Response(null, { status: 204 });
    }
    return json({});
  });
  const calls = (method: string) => fetch.mock.calls.filter(([, init]) => (init?.method ?? "GET") === method);
  return { calls };
}

const two: QuestTask[] = [
  { id: "t1", title: "Research the company", isDone: true },
  { id: "t2", title: "Write STAR stories", isDone: false },
];

describe("TaskList (FR-QUEST-06)", () => {
  it("lists the Tasks in order with progress", async () => {
    mockTasksApi(two);
    renderWithApp(<TaskList questId="q1" sagaId="s1" />);

    const boxes = await screen.findAllByRole("checkbox");
    expect(boxes.map((b) => b.getAttribute("aria-label"))).toEqual(["Research the company", "Write STAR stories"]);
    expect(boxes[0]).toBeChecked();
    expect(boxes[1]).not.toBeChecked();
    expect(screen.getByLabelText("1 of 2 done")).toHaveTextContent("1 / 2");
  });

  it("checks a Task off right away and saves it", async () => {
    const api = mockTasksApi(two);
    renderWithApp(<TaskList questId="q1" sagaId="s1" />);

    await userEvent.click(await screen.findByRole("checkbox", { name: "Write STAR stories" }));

    expect(screen.getByRole("checkbox", { name: "Write STAR stories" })).toBeChecked();
    const [url, init] = api.calls("PATCH")[0]!;
    expect(String(url)).toContain("/tasks/t2");
    expect(init?.body).toBe(JSON.stringify({ isDone: true }));
  });

  it("adds a Task with Enter and keeps the field ready for the next", async () => {
    const api = mockTasksApi([]);
    renderWithApp(<TaskList questId="q1" sagaId="s1" />);

    const field = await screen.findByRole("textbox", { name: "Add a Task" });
    await userEvent.type(field, "Mock interview{Enter}");

    expect(await screen.findByRole("checkbox", { name: "Mock interview" })).toBeInTheDocument();
    expect(field).toHaveValue("");
    expect(field).toHaveFocus();
    expect(api.calls("POST")[0]![1]?.body).toBe(JSON.stringify({ title: "Mock interview" }));
  });

  it("renames a Task by clicking its title", async () => {
    const api = mockTasksApi(two);
    renderWithApp(<TaskList questId="q1" sagaId="s1" />);

    await userEvent.click(await screen.findByRole("button", { name: "Write STAR stories" }));
    const edit = screen.getByRole("textbox", { name: "Rename Write STAR stories" });
    await userEvent.clear(edit);
    await userEvent.type(edit, "Write 5 STAR stories{Enter}");

    expect(await screen.findByRole("checkbox", { name: "Write 5 STAR stories" })).toBeInTheDocument();
    expect(api.calls("PATCH")[0]![1]?.body).toBe(JSON.stringify({ title: "Write 5 STAR stories" }));
  });

  it("deletes a Task", async () => {
    const api = mockTasksApi(two);
    renderWithApp(<TaskList questId="q1" sagaId="s1" />);

    await userEvent.click(await screen.findByRole("button", { name: "Delete Research the company" }));

    expect(screen.queryByRole("checkbox", { name: "Research the company" })).not.toBeInTheDocument();
    expect(String(api.calls("DELETE")[0]![0])).toContain("/tasks/t1");
  });

  it("says when the 50-Task limit is reached", async () => {
    mockTasksApi(Array.from({ length: 50 }, (_, i) => ({ id: `t${i}`, title: `Step ${i + 1}`, isDone: false })));
    renderWithApp(<TaskList questId="q1" sagaId="s1" />);

    expect(await screen.findByText("This Quest has 50 Tasks, the most allowed.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Add a Task" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(50);
  });

  it("undoes a change another tab beat it to, and says the checklist changed (NFR-DATA-02)", async () => {
    failingApi({ PATCH: 409 });
    const user = userEvent.setup();
    renderWithApp(<TaskList questId="q1" sagaId="s1" />);

    const box = await screen.findByRole("checkbox", { name: "Write STAR stories" });
    await user.click(box);

    expect(await screen.findByText("The checklist changed")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Write STAR stories" })).not.toBeChecked();
  });

  it("says so when a Task was already deleted somewhere else", async () => {
    failingApi({ DELETE: 404 });
    const user = userEvent.setup();
    renderWithApp(<TaskList questId="q1" sagaId="s1" />);

    await user.click(await screen.findByRole("button", { name: "Delete Write STAR stories" }));

    expect(await screen.findByText("That Task is gone")).toBeInTheDocument();
  });
});

/** Lists `two`, and answers the given methods with an error status. */
function failingApi(failures: Record<string, number>) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
    const status = failures[init?.method ?? "GET"];
    if (status) {
      return new Response(JSON.stringify({ title: "Refused", status }), { status, headers: { "content-type": "application/problem+json" } });
    }
    return new Response(JSON.stringify(two), { status: 200, headers: { "content-type": "application/json" } });
  });
}
