import { card, expect, test } from "../support/test.ts";

test("captures Quests from any screen with Q", { tag: ["@FR-QUICK-01", "@FR-QUICK-02"] }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  await page.goto("/hero");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await page.keyboard.press("q");
  await expect(page.getByLabel("Quest", { exact: true })).toBeFocused();
  await page.keyboard.type("Email the recruiter");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "JOB-1 · Email the recruiter" })).toBeVisible();
  await page.keyboard.type("Buy a quill");   // the field stays open, and q is only a letter here
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "JOB-2 · Buy a quill" })).toBeVisible();
  expect(await api.titles(saga, "backlog")).toEqual(["Buy a quill", "Email the recruiter"]);

  await page.getByRole("link", { name: "JOB-2 · Buy a quill" }).click();
  await expect(page.getByRole("dialog", { name: "JOB-2: Buy a quill" })).toBeVisible();
});

test("adds straight to another Saga and column", { tag: "@FR-QUICK-02" }, async ({ page, api, member: _ }) => {
  await api.saga("Job search", "JOB");
  const thesis = await api.saga("Thesis", "THES");
  await page.goto("/s/JOB/board");
  await page.getByRole("button", { name: /Quick add/ }).click();
  await page.getByLabel("Saga", { exact: true }).selectOption("Thesis");
  await page.getByLabel("Add to").selectOption("Verdandi · In progress");
  await page.getByLabel("Quest", { exact: true }).fill("Write chapter 2");
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "THES-1 · Write chapter 2" }).click();
  await expect(page.getByRole("dialog", { name: "THES-1: Write chapter 2" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card(page, "Write chapter 2")).toBeVisible();
  expect(await api.titles(thesis, "verdandi")).toEqual(["Write chapter 2"]);
});

test("asks for a first Saga when there isn't one", { tag: "@FR-QUICK-02" }, async ({ page, member: _ }) => {
  await page.goto("/hero");
  await page.getByRole("button", { name: /Quick add/ }).click();
  await page.getByLabel("Name", { exact: true }).fill("Job search");
  await page.keyboard.press("Enter");
  await page.getByLabel("Quest", { exact: true }).fill("Fix resume");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "JS-1 · Fix resume" })).toBeVisible();
});
