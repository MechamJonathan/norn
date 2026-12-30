import { card, column, expect, expectCards, settled, test, wholeCard } from "../support/test.ts";

test("adds a Quest to the top of its column", { tag: "@FR-QUEST-01" }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.quest(saga, "Fix resume");
  await page.goto("/s/JOB/board");

  await column(page, "Skuld").getByRole("button", { name: "+ Add Quest" }).click();
  await page.keyboard.type("Apply to Acme");
  await page.keyboard.press("Enter");

  await expectCards(page, "Skuld", ["Apply to Acme", "Fix resume"]);
  await expect(wholeCard(page, "Apply to Acme")).toContainText("medium");
});

test("edits a Quest, at its own address", { tag: ["@FR-QUEST-02", "@FR-QUEST-04", "@FR-QUEST-05"] }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.quest(saga, "Fix resume");
  const yesterday = await api.day(-1);
  await page.goto("/s/JOB/board");
  await card(page, "Fix resume").click();

  const quest = page.getByRole("dialog");
  await quest.getByLabel("Title").fill("Rewrite resume");
  await quest.getByLabel("Priority").selectOption("Urgent");
  await quest.getByLabel("Due date").fill(yesterday);
  await quest.getByLabel("Description").click();
  await page.keyboard.type("One page only.");
  await quest.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("JOB-1 is up to date.")).toBeVisible();

  await page.reload();   // the address still opens this Quest
  await expect(quest.getByLabel("Title")).toHaveValue("Rewrite resume");
  await expect(quest.getByLabel("Priority")).toHaveValue("urgent");
  await expect(quest.getByLabel("Due date")).toHaveValue(yesterday);
  await expect(quest.getByLabel("Description")).toHaveText("One page only.");

  await quest.getByRole("button", { name: "Close" }).click();
  await expect(wholeCard(page, "Rewrite resume")).toContainText("urgent");
  await expect(wholeCard(page, "Rewrite resume")).toContainText("Overdue");
});

test("says when a save fails, and asks before closing with unsaved edits", { tag: "@NFR-DATA-03" }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  const { id } = await api.quest(saga, "Fix resume");
  await page.goto("/s/JOB/board");
  await card(page, "Fix resume").click();
  const quest = page.getByRole("dialog", { name: "JOB-1: Fix resume" });
  const title = quest.getByLabel("Title");

  await page.route(`**/api/v1/quests/${id}`, (route) => (route.request().method() === "PATCH" ? route.abort() : route.continue()));
  await title.fill("Rewrite resume");
  await quest.getByRole("button", { name: "Save", exact: true }).click();
  await expect(quest.getByRole("alert")).toHaveText(/^Couldn't save\./);
  await page.unroute(`**/api/v1/quests/${id}`);

  const ask = page.getByRole("alertdialog", { name: "Discard changes?" });
  await title.press("Escape");
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await expect(ask).toBeHidden();
  await expect(title).toHaveValue("Rewrite resume");
  await expect(title).toBeFocused();

  await quest.getByRole("button", { name: "Save", exact: true }).click();   // the connection is back
  await expect(page.getByText("JOB-1 is up to date.")).toBeVisible();

  const saved = page.getByRole("dialog", { name: "JOB-1: Rewrite resume" });
  await saved.getByLabel("Title").fill("Never mind");
  await page.mouse.click(5, 5);   // outside the window
  await ask.getByRole("button", { name: "Discard" }).click();
  await expect(saved).toBeHidden();
  await expect(card(page, "Rewrite resume")).toBeFocused();   // back to where I was
  await expect(card(page, "Rewrite resume")).toBeVisible();
  expect((await api.getQuest(id)).title).toBe("Rewrite resume");
});

test("never marks a finished Quest overdue", { tag: "@FR-QUEST-05" }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.quest(saga, "Fix resume", { status: "urd", dueDate: await api.day(-3) });
  await page.goto("/s/JOB/board");
  await expect(wholeCard(page, "Fix resume")).toContainText("Due ");
  await expect(wholeCard(page, "Fix resume")).not.toContainText("Overdue");
});

test("keeps a checklist of Tasks", { tag: "@FR-QUEST-06" }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.quest(saga, "Apply to Acme");
  await page.goto("/s/JOB/board");
  await card(page, "Apply to Acme").click();

  const tasks = page.getByRole("region", { name: "Tasks" });
  const rows = tasks.getByRole("listitem");
  const add = tasks.getByRole("textbox", { name: "Add a Task" });
  for (const [i, title] of ["Cover letter", "Find a contact", "Typo"].entries()) {
    await add.fill(title);
    await add.press("Enter");
    await expect(rows).toHaveCount(i + 1);
  }

  await tasks.getByRole("button", { name: "Delete Typo" }).click();
  await tasks.getByRole("button", { name: "Find a contact", exact: true }).click();
  await tasks.getByRole("textbox", { name: "Rename Find a contact" }).fill("Find a referral");
  await page.keyboard.press("Enter");
  await expect(rows).toHaveText(["Cover letter", "Find a referral"]);

  // Reorder from the keyboard: pick up the second, move it up, drop it.
  await tasks.getByRole("button", { name: "Reorder Find a referral" }).focus();
  await page.keyboard.press("Space");
  await settled(page);
  await page.keyboard.press("ArrowUp");
  await settled(page);
  await page.keyboard.press("Space");
  await expect(rows).toHaveText(["Find a referral", "Cover letter"]);

  await tasks.getByRole("checkbox", { name: "Cover letter" }).click();
  await expect(tasks.getByLabel("1 of 2 done")).toBeVisible();
  await expect(page.getByText("Task done: “Cover letter”")).toBeVisible();
  const saved = page.waitForResponse((r) => r.request().method() === "PATCH" && r.ok());   // the box is ticked before it's saved
  await tasks.getByRole("checkbox", { name: "Find a referral" }).click();
  await expect(tasks.getByLabel("2 of 2 done")).toBeVisible();
  await saved;

  await page.reload();
  await expect(rows).toHaveText(["Find a referral", "Cover letter"]);
  await expect(tasks.getByRole("checkbox", { name: "Cover letter" })).toBeChecked();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(column(page, "Skuld").getByText("2 of 2 Tasks done")).toBeAttached();   // still in Skuld: moving it is my call
});

test("deletes a Quest, after asking", { tag: "@FR-QUEST-09" }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.quest(saga, "Made by mistake");
  await page.goto("/s/JOB/board");
  await card(page, "Made by mistake").click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete forever" }).click();

  await expect(page.getByRole("dialog")).toBeHidden();
  await expectCards(page, "Skuld", []);
  expect(await api.titles(saga, "skuld")).toEqual([]);
});
