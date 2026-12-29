import type { Page } from "@playwright/test";
import { card, expect, moveTo, settled, test } from "../support/test.ts";
import { newMember } from "../support/api.ts";

const save = async (page: Page, name: string) => {
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await settled(page);
  await page.screenshot({ path: `../docs/images/${name}.png` });
};

/** One made-up member with a realistic week. Due dates are relative, so the pictures look the same whenever they're taken. */
test("the README's screenshots", async ({ page, api }) => {
  await api.register({ ...newMember(), displayName: "Astrid" });
  const job = await api.saga("Job search", "JOB");
  const thesis = await api.saga("Thesis", "THES");

  // Added bottom to top, because each new Quest goes on top.
  await api.quest(job, "Set up a portfolio site", { status: "urd", priority: "high" });
  await api.quest(job, "Update LinkedIn", { status: "urd", priority: "low" });
  await api.quest(job, "Ask Dana for a reference", { status: "urd" });
  await api.quest(job, "Rewrite resume summary", { status: "urd", priority: "high" });
  await api.quest(thesis, "Choose a topic", { status: "urd" });

  await api.quest(job, "Practice system design questions", { priority: "low" });
  await api.quest(job, "Follow up with Acme", { dueDate: await api.day(5) });
  await api.quest(job, "Email the recruiter at Northwind", { priority: "high", dueDate: await api.day(1) });
  await api.quest(job, "Send portfolio link to recruiter", { priority: "urgent", dueDate: await api.day(-2) });
  await api.quest(job, "Write a post about the board", { status: "verdandi", priority: "low" });
  const interview = await api.quest(job, "Prepare for the Initech interview", {
    status: "skuld", priority: "high", dueDate: await api.day(),
    description: "Video call with two engineers. An hour of pairing, then questions.",
  });
  for (const title of ["Read about the team", "Rehearse two project stories", "Write questions to ask", "Test camera and mic"]) await api.task(interview, title);
  for (const title of ["Learn Rust", "Look into meetups"]) await api.quest(job, title, { status: "backlog" });

  await api.quest(thesis, "Send the draft to my advisor", { priority: "high", dueDate: await api.day() });
  await api.quest(thesis, "Write chapter 2", { status: "verdandi" });

  // Started through the page, so the Quest Log has something to show.
  await page.goto("/s/JOB/board");
  await moveTo(page, interview.key, "Verdandi · top");
  await card(page, "Prepare for the Initech interview").click();
  const quest = page.getByRole("dialog");
  for (const title of ["Read about the team", "Rehearse two project stories"]) {
    await quest.getByRole("checkbox", { name: title }).click();
    await expect(quest.getByRole("checkbox", { name: title })).toBeChecked();
  }
  await api.note(interview, "Dana says they care most about testing.");
  await page.reload();
  await expect(quest.getByText("Dana says they care most about testing.")).toBeVisible();
  await save(page, "quest");

  await page.keyboard.press("Escape");
  await expect(quest).toBeHidden();
  await expect(page.getByText("2/4")).toBeVisible();
  await save(page, "board");

  await page.goto("/today");
  await expect(page.getByText("Send the draft to my advisor")).toBeVisible();
  await save(page, "today");
});
