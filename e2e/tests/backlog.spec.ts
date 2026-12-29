import { card, column, drag, expect, expectCards, moveTo, test } from "../support/test.ts";

test("lists, orders and commits the Backlog", { tag: ["@FR-BACKLOG-01", "@FR-BACKLOG-02", "@FR-BACKLOG-03"] }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.column(saga, "backlog", ["A", "B", "C"]);
  await api.column(saga, "skuld", ["D"]);
  await page.goto("/s/JOB/board");
  await page.getByRole("link", { name: "Backlog" }).first().click();

  await expectCards(page, "Backlog", ["A", "B", "C"]);
  await expect(column(page, "Backlog").getByLabel("3 Quests")).toBeVisible();

  await drag(page, card(page, "C"), card(page, "A"));
  await expectCards(page, "Backlog", ["C", "A", "B"]);
  await expect.poll(() => api.titles(saga, "backlog")).toEqual(["C", "A", "B"]);

  await moveTo(page, "JOB-1", "Skuld · bottom");
  await expect(page.getByText("JOB-1 is on the board.")).toBeVisible();
  await expectCards(page, "Backlog", ["A", "B"]);
  expect(await api.titles(saga, "skuld")).toEqual(["D", "C"]);
});
