import { expect, moveTo, test } from "../support/test.ts";

test("collects what needs me today, from every Saga", { tag: ["@FR-TODAY-01", "@FR-TODAY-03"] }, async ({ page, api, member: _ }) => {
  const job = await api.saga("Job search", "JOB");
  const thesis = await api.saga("Thesis", "THES");
  await api.quest(job, "Apply to Acme", { dueDate: await api.day(-2) });
  await api.quest(thesis, "Send the draft", { dueDate: await api.day() });
  await api.quest(thesis, "Write chapter 2", { status: "verdandi" });
  await api.quest(job, "Next week's problem", { dueDate: await api.day(7) });

  await page.goto("/today");
  const group = (name: string) => page.getByRole("region", { name, exact: true });
  await expect(group("Overdue")).toContainText("Apply to Acme");
  await expect(group("Due today")).toContainText("Send the draft");
  await expect(group("In progress")).toContainText("Write chapter 2");
  await expect(page.getByText("Next week's problem")).toBeHidden();

  await moveTo(page, "JOB-1", "Urd");
  await expect(page.getByText("Quest complete")).toBeVisible();
  await expect(group("Overdue")).toContainText("Nothing overdue.");
  expect(await api.titles(job, "urd")).toEqual(["Apply to Acme"]);

  await page.getByRole("button", { name: "Send the draft" }).click();
  await expect(page.getByRole("dialog", { name: "THES-1: Send the draft" })).toBeVisible();
});
