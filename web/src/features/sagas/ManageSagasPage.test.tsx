import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { SagaOverview } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { ManageSagasPage } from "./ManageSagasPage";

const overview: SagaOverview[] = [
  { id: "s1", key: "JOB", name: "Job search", color: "#8ec5e8", completedAt: null, questCount: 9, doneCount: 3 },
  { id: "s2", key: "MOVE", name: "Move apartments", color: "#8ec5e8", completedAt: "2026-11-30T12:00:00Z", questCount: 12, doneCount: 12 },
];

/** Fake API: answers the overview and records every other call. A fresh Response per call. */
function mockApi() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    const body = url.endsWith("/sagas/overview")
      ? overview
      : url.endsWith("/sagas")
        ? overview.filter((s) => s.completedAt === null)   // the switcher's list
        : url.endsWith("/auth/me")
          ? null
          : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
}

describe("ManageSagasPage (FR-SAGA-03–05)", () => {
  it("lists active and completed Sagas separately, with progress", async () => {
    mockApi();
    renderWithApp(<ManageSagasPage />, { route: "/sagas" });

    const active = await screen.findByRole("region", { name: "Active" });
    const completed = screen.getByRole("region", { name: "Completed" });
    expect(within(active).getByRole("link", { name: "Job search" })).toHaveAttribute("href", "/s/JOB/board");
    expect(within(active).getByText("3 of 9 done")).toBeInTheDocument();
    expect(within(completed).getByText("Move apartments")).toBeInTheDocument();
    expect(within(completed).getByRole("button", { name: "Restore" })).toBeInTheDocument();
  });

  it("marks a Saga as completed through the archive endpoint", async () => {
    const fetchMock = mockApi();
    renderWithApp(<ManageSagasPage />, { route: "/sagas" });

    await userEvent.click(await screen.findByRole("button", { name: "Mark as completed: Job search" }));

    expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith("/sagas/s1/archive") && init?.method === "POST")).toBe(true);
  });

  it("only enables Delete forever once the Saga's name is typed", async () => {
    const fetchMock = mockApi();
    const user = userEvent.setup();
    renderWithApp(<ManageSagasPage />, { route: "/sagas" });

    await user.click(await screen.findByRole("button", { name: "Delete Job search" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Delete forever" });
    expect(within(dialog).getByText(/9 Quests/)).toBeInTheDocument();
    expect(confirm).toBeDisabled();

    await user.type(within(dialog).getByLabelText(/to confirm/), "Job sear");
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/to confirm/), "ch");
    expect(confirm).toBeEnabled();

    await user.click(confirm);
    const deleteCall = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith("/sagas/s1") && init?.method === "DELETE");
    expect(JSON.parse(String(deleteCall![1]!.body))).toEqual({ confirmName: "Job search" });
  });
});
