import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardCard } from "../../shared/api/types";
import { CardBody } from "./QuestCard";

const card: BoardCard = {
  id: "q1", key: "JOB-1", title: "Prep for interview", status: "skuld", priority: "medium", dueDate: null,
  taskCount: 5, tasksDone: 2, dueState: "none", inColumnSince: null, noteCount: 0, version: "101",
};

describe("CardBody checklist progress (FR-QUEST-06)", () => {
  it("shows Task progress like 2/5, with a screen-reader sentence", () => {
    render(<CardBody card={card} />);

    expect(screen.getByText("2/5")).toBeInTheDocument();
    expect(screen.getByText("2 of 5 Tasks done")).toBeInTheDocument();
  });

  it("shows nothing when the Quest has no Tasks", () => {
    render(<CardBody card={{ ...card, taskCount: 0, tasksDone: 0 }} />);

    expect(screen.queryByText(/Tasks done/)).not.toBeInTheDocument();
  });
});

describe("CardBody due dates (FR-QUEST-05)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 18, 12));   // Friday, Dec 18
  });
  afterEach(() => vi.useRealTimers());

  it.each([
    ["2026-12-15", "overdue", "Overdue · Dec 15"],
    ["2026-12-18", "today", "Due today"],
    ["2026-12-19", "soon", "Due tomorrow"],
    ["2026-12-20", "soon", "Due Sun"],
    ["2027-01-10", "upcoming", "Due Jan 10"],
    ["2026-12-10", "none", "Due Dec 10"],   // a done Quest: never overdue
  ] as const)("a Quest due %s (%s) says “%s”", (dueDate, dueState, text) => {
    render(<CardBody card={{ ...card, taskCount: 0, dueDate, dueState }} />);

    expect(screen.getByText(text)).toBeInTheDocument();
  });
});

describe("CardBody time in column and notes (FR-QUEST-13)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-18T19:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  const since = (days: number, hours = 0) => new Date(Date.parse("2026-12-18T19:00:00Z") - (days * 24 + hours) * 3_600_000).toISOString();

  it("shows how long the Quest has sat in its column, in days then weeks", () => {
    const { rerender } = render(<CardBody card={{ ...card, status: "verdandi", inColumnSince: since(4, 3) }} />);
    expect(screen.getByText("4d")).toBeInTheDocument();
    expect(screen.getByText("In Verdandi for 4 days")).toBeInTheDocument();

    rerender(<CardBody card={{ ...card, status: "backlog", inColumnSince: since(20) }} />);
    expect(screen.getByText("2w")).toBeInTheDocument();
    expect(screen.getByText("In the Backlog for 20 days")).toBeInTheDocument();
  });

  it("says nothing for under a day, for finished Quests, or without a log", () => {
    const { rerender } = render(<CardBody card={{ ...card, inColumnSince: since(0, 20) }} />);
    expect(screen.queryByText(/ for \d+ day/)).not.toBeInTheDocument();

    rerender(<CardBody card={{ ...card, status: "urd", inColumnSince: since(9) }} />);
    expect(screen.queryByText(/ for \d+ day/)).not.toBeInTheDocument();

    rerender(<CardBody card={{ ...card, inColumnSince: null }} />);
    expect(screen.queryByText(/ for \d+ day/)).not.toBeInTheDocument();
  });

  it("counts the Quest's notes", () => {
    const { rerender } = render(<CardBody card={{ ...card, noteCount: 2 }} />);
    expect(screen.getByText("2 notes")).toBeInTheDocument();

    rerender(<CardBody card={{ ...card, noteCount: 1 }} />);
    expect(screen.getByText("1 note")).toBeInTheDocument();

    rerender(<CardBody card={{ ...card, noteCount: 0 }} />);
    expect(screen.queryByText(/\bnotes?\b/)).not.toBeInTheDocument();
  });
});

