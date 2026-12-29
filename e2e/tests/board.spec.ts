import { card, column, drag, expect, expectCards, moveTo, settled, test } from "../support/test.ts";

test("shows the three columns with their counts, and leaves the Backlog out", { tag: "@FR-BOARD-01" }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.column(saga, "skuld", ["Fix resume", "Apply to Acme"]);
  await api.quest(saga, "Learn Rust", { status: "backlog" });
  await page.goto("/s/JOB/board");

  await expectCards(page, "Skuld", ["Fix resume", "Apply to Acme"]);
  await expect(column(page, "Skuld")).toContainText("To do2");
  await expect(column(page, "Verdandi")).toContainText("In progress0");
  await expect(column(page, "Urd")).toContainText("Done0");
  await expect(card(page, "Learn Rust")).toBeHidden();
});

test("drags a card to another column", { tag: "@FR-BOARD-02" }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  const [quest] = await api.column(saga, "skuld", ["Fix resume", "Apply to Acme"]);
  await api.column(saga, "urd", ["Buy a suit"]);
  await page.goto("/s/JOB/board");

  await drag(page, card(page, "Fix resume"), column(page, "Verdandi"), 0.3);
  await expectCards(page, "Verdandi", ["Fix resume"]);
  await expect.poll(() => api.titles(saga, "verdandi")).toEqual(["Fix resume"]);

  await drag(page, card(page, "Fix resume"), card(page, "Buy a suit"));
  await expect(page.getByText("Quest complete")).toBeVisible();
  expect((await api.getQuest(quest!.id)).completedAt).not.toBeNull();

  await page.reload();
  await expectCards(page, "Skuld", ["Apply to Acme"]);
  await expect(column(page, "Urd")).toContainText("Fix resume");
});

test("drags a card up its column", { tag: "@FR-BOARD-03" }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.column(saga, "skuld", ["A", "B", "C"]);
  await page.goto("/s/JOB/board");

  await drag(page, card(page, "C"), card(page, "B"));
  await expectCards(page, "Skuld", ["A", "C", "B"]);
  await expect.poll(() => api.titles(saga, "skuld")).toEqual(["A", "C", "B"]);
  await page.reload();
  await expectCards(page, "Skuld", ["A", "C", "B"]);
});

test("moves a card with the keyboard", { tag: "@FR-BOARD-04" }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.column(saga, "skuld", ["A", "B"]);
  await page.goto("/s/JOB/board");

  await card(page, "B").focus();
  await page.keyboard.press("Space");
  await expect(page.getByText("JOB-1 is in Skuld, position 2 of 2.")).toBeAttached();   // what a screen reader hears
  await settled(page);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("JOB-1 is in Verdandi, position 1 of 1.")).toBeAttached();
  await page.keyboard.press("Space");
  await expect(page.getByText("JOB-1 moved to Verdandi.")).toBeAttached();
  await expect.poll(() => api.titles(saga, "verdandi")).toEqual(["B"]);
});

test("moves a card with Move to…", { tag: ["@FR-BOARD-04", "@FR-BACKLOG-04"] }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.column(saga, "skuld", ["A", "B"]);
  await api.column(saga, "verdandi", ["C", "D"]);
  await api.column(saga, "backlog", ["E"]);
  await page.goto("/s/JOB/board");

  await moveTo(page, "JOB-2", "Verdandi · bottom");
  await expectCards(page, "Verdandi", ["C", "D", "A"]);
  await expect.poll(() => api.titles(saga, "verdandi")).toEqual(["C", "D", "A"]);

  await moveTo(page, "JOB-1", "Backlog · top");
  await expect(page.getByText("JOB-1 is off the board.")).toBeVisible();
  await expectCards(page, "Skuld", []);
  expect(await api.titles(saga, "backlog")).toEqual(["B", "E"]);
});

test("keeps both moves made in two tabs", { tag: "@FR-BOARD-07" }, async ({ page, context, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.column(saga, "skuld", ["A", "B", "C"]);
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.goto("/s/JOB/board");
    await expectCards(tab, "Skuld", ["A", "B", "C"]);
  }
  // Keep the second tab out of date: it doesn't hear about the first one's move.
  await moveTo(page, "JOB-3", "Verdandi · top");
  await expect.poll(() => api.titles(saga, "verdandi")).toEqual(["A"]);
  await moveTo(other, "JOB-1", "Urd · top");
  await expect.poll(() => api.titles(saga, "urd")).toEqual(["C"]);

  for (const tab of [page, other]) {
    await tab.reload();
    await expectCards(tab, "Skuld", ["B"]);
    await expectCards(tab, "Verdandi", ["A"]);
    await expectCards(tab, "Urd", ["C"]);
  }
});

test("says so when another tab moved the card first", { tag: "@FR-BOARD-07" }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.column(saga, "skuld", ["A"]);
  await page.goto("/s/JOB/board");
  await expectCards(page, "Skuld", ["A"]);

  // The other tab's move reaches the server just before this one's.
  const other = await page.context().newPage();
  await page.route("**/move", async (route) => {
    await other.goto("/s/JOB/board");
    await moveTo(other, "JOB-1", "Urd · top");
    await expect.poll(() => api.titles(saga, "urd")).toEqual(["A"]);
    await route.continue();
  });
  await moveTo(page, "JOB-1", "Verdandi · top");

  await expect(page.getByText("The board changed")).toBeVisible();
  await expectCards(page, "Urd", ["A"]);   // now up to date
  await expectCards(page, "Verdandi", []);
});

test("puts a card back when the network drops", { tag: "@NFR-DATA-03" }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.column(saga, "skuld", ["A"]);
  await page.goto("/s/JOB/board");
  await page.route("**/move", (route) => route.abort());
  await moveTo(page, "JOB-1", "Verdandi · top");

  await expect(page.getByText("Couldn't save")).toBeVisible();
  await expectCards(page, "Skuld", ["A"]);
});

test("filters the board, and drops between the cards it shows", { tag: ["@FR-FILTER-01", "@FR-FILTER-03"] }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  for (const [title, priority] of [["D", "urgent"], ["C", "low"], ["B", "low"], ["A", "urgent"]] as const) await api.quest(saga, title, { priority });
  await api.quest(saga, "X", { priority: "urgent", status: "verdandi" });
  await page.goto("/s/JOB/board");

  await page.getByRole("button", { name: "Priority Any" }).click();
  await page.getByRole("menuitemcheckbox", { name: "urgent" }).click();
  await page.keyboard.press("Escape");
  await expectCards(page, "Skuld", ["A", "D"]);
  await expect(column(page, "Skuld")).toContainText("2 of 4");
  await expect(page.getByText("Showing 3 of 5 Quests")).toBeVisible();

  await drag(page, card(page, "X"), card(page, "D"), 0.3);
  await expectCards(page, "Skuld", ["A", "X", "D"]);
  await expect.poll(() => api.titles(saga, "skuld")).toEqual(["A", "X", "B", "C", "D"]);

  await page.reload();   // the filter is in the address
  await expectCards(page, "Skuld", ["A", "X", "D"]);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expectCards(page, "Skuld", ["A", "X", "B", "C", "D"]);
});
