import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { BoardCard } from "../../shared/api/types";
import { CardBody } from "./QuestCard";

const card: BoardCard = {
  id: "q1", key: "JOB-1", title: "Prep for interview", status: "skuld", priority: "medium", dueDate: null,
  taskCount: 5, tasksDone: 2, version: "101",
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
