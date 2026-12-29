import { expect, expectCards, moveTo, signIn, signOut, test } from "../support/test.ts";

test("works on a phone: sign in, open the board, move a card", { tag: ["@FR-BOARD-04", "@FR-MOBILE-01"] }, async ({ page, api, member }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.quest(saga, "Fix resume");
  await page.goto("/");
  await signOut(page);
  await signIn(page, member);
  await page.getByRole("link", { name: "Quest Board" }).tap();
  await expectCards(page, "Skuld", ["Fix resume"]);

  await moveTo(page, "JOB-1", "Verdandi · top");
  await expectCards(page, "Verdandi", ["Fix resume"]);
  await expect.poll(() => api.titles(saga, "verdandi")).toEqual(["Fix resume"]);

  const { page: width, screen } = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: document.documentElement.clientWidth }));
  expect(width, "the page is no wider than the screen").toBeLessThanOrEqual(screen);
});
