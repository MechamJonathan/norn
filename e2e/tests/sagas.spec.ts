import { column, expect, test } from "../support/test.ts";

test("refuses a key that's already used", { tag: "@FR-SAGA-01" }, async ({ page, api, member: _ }) => {
  await api.saga("Job search", "JOB");
  await page.goto("/sagas");
  await page.getByRole("button", { name: "+ New Saga" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Jobs around the house");
  await page.getByLabel("Key", { exact: true }).fill("JOB");
  await page.getByRole("button", { name: "Create Saga" }).click();
  await expect(page.getByRole("dialog")).toContainText(/already/i);

  await page.getByLabel("Key", { exact: true }).fill("HOME");
  await page.getByRole("button", { name: "Create Saga" }).click();
  await expect(page.getByRole("link", { name: "Jobs around the house" })).toBeVisible();
});

test("switches Sagas, and remembers the last one", { tag: "@FR-SAGA-02" }, async ({ page, api, member: _ }) => {
  const thesis = await api.saga("Thesis", "THES");
  await api.saga("Job search", "JOB");
  await api.quest(thesis, "Write chapter 2");

  await page.goto("/s/JOB/board");
  await page.getByRole("button", { name: "Switch Saga" }).click();
  await expect(page.getByRole("menuitem")).toHaveText([/Job search/, /Thesis/, /New Saga/]);   // A to Z
  await page.getByRole("menuitem", { name: "Thesis" }).click();
  await expect(column(page, "Skuld")).toContainText("Write chapter 2");

  await page.goto("/sagas");
  await page.getByRole("link", { name: "Quest Board" }).click();
  await expect(page).toHaveURL("/s/THES/board");
});

test("renames a Saga but keeps its key", { tag: "@FR-SAGA-03" }, async ({ page, api, member: _ }) => {
  await api.saga("Job search", "JOB");
  await page.goto("/sagas");
  await page.getByRole("button", { name: "Rename Job search" }).click();
  await page.getByLabel("New name for JOB").fill("Dream job");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "Dream job" })).toBeVisible();

  await page.goto("/s/JOB/board");
  await expect(page.getByRole("button", { name: "Switch Saga" })).toContainText("Dream job");
});
