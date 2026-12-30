import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type { Api } from "../support/api.ts";
import { card, column, expect, expectCards, settled, test } from "../support/test.ts";

/** Fails on any serious or critical problem axe finds (QR-TEST-05), naming each one and where it is. */
async function expectAccessible(page: Page, screen: string, { menuOpen = false } = {}) {
  await settled(page);   // something half faded in looks like poor contrast
  const axe = new AxeBuilder({ page });
  // An open menu keeps the focus inside itself while the page behind is hidden from screen readers. axe knows
  // windows do this but not menus, and would report every link on the page.
  if (menuOpen) axe.disableRules("aria-hidden-focus");
  const { violations } = await axe.analyze();
  const bad = violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} (${n.any[0]?.message ?? v.help})`));
  expect.soft(bad, screen).toEqual([]);
}

/** A bit of everything: priorities, due dates, Tasks, two Sagas and a finished Quest. */
async function setTheScene(api: Api) {
  const saga = await api.saga("Job search", "JOB");
  await api.saga("Thesis", "THES");
  await api.quest(saga, "Pay rent", { priority: "urgent", dueDate: await api.day(-1) });
  await api.quest(saga, "Call Ada", { priority: "high", dueDate: await api.day() });
  await api.quest(saga, "Book train", { priority: "low", dueDate: await api.day(1) });
  await api.quest(saga, "Write to Acme", { status: "verdandi", dueDate: await api.day(20) });
  await api.quest(saga, "Fix resume", { status: "urd" });
  await api.quest(saga, "Learn Rust", { status: "backlog" });
}

test("the signed-out pages have no serious accessibility problems", { tag: "@NFR-A11Y-01" }, async ({ page }) => {
  for (const path of ["/login", "/register"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 2 })).toBeVisible();
    await expectAccessible(page, path);
  }
});

test("a new member's first page has no serious accessibility problems", { tag: "@NFR-A11Y-01" }, async ({ page, member: _ }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectAccessible(page, "/ with no Sagas");
});

test("every page has no serious accessibility problems", { tag: ["@NFR-A11Y-01", "@NFR-A11Y-03"] }, async ({ page, api, member: _ }) => {
  await setTheScene(api);
  for (const path of ["/today", "/s/JOB/board", "/s/JOB/board?priority=urgent", "/s/JOB/backlog", "/sagas", "/hero", "/settings", "/change-password"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Loading…")).toBeHidden();
    await expectAccessible(page, path);
  }
});

test("windows and menus have no serious accessibility problems", { tag: ["@NFR-A11Y-01", "@NFR-A11Y-03"] }, async ({ page, api, member: _ }) => {
  await setTheScene(api);
  await page.goto("/s/JOB/board");

  await card(page, "Pay rent").click();
  await expect(page.getByText("Created in Skuld")).toBeVisible();
  await expectAccessible(page, "a Quest");
  await page.getByRole("dialog").getByLabel("Title").fill("Pay the rent");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expectAccessible(page, "Discard changes?");
  await page.getByRole("button", { name: "Discard" }).click();

  await page.getByRole("button", { name: "Move JOB-1 to…" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expectAccessible(page, "Move to…", { menuOpen: true });
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Priority Any" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expectAccessible(page, "the Priority filter", { menuOpen: true });
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /Quick add/ }).click();
  await page.getByLabel("Quest", { exact: true }).fill("Buy a suit");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: /Buy a suit/ })).toBeVisible();
  await expectAccessible(page, "Quick add");
});

test("everything important works from the keyboard alone", { tag: "@NFR-A11Y-02" }, async ({ page, api, member, browserName }) => {
  test.skip(browserName === "webkit", "Safari's Tab key skips links and buttons unless the person turns that on");
  await api.saga("Job search", "JOB");
  await page.context().clearCookies();
  await page.goto("/login?returnTo=/s/JOB/board");

  /** Presses Tab until the right thing has focus, as someone without a mouse would. */
  async function tabTo(name: RegExp) {
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const focused = page.locator(":focus");
      if ((await focused.count()) > 0 && name.test(await focused.ariaSnapshot())) return;
    }
    throw new Error(`Tab never reached ${name}`);
  }

  await tabTo(/textbox "Email"/);
  await page.keyboard.type(member.email);
  await tabTo(/textbox "Password"/);
  await page.keyboard.type(member.password);
  await page.keyboard.press("Enter");
  await expect(column(page, "Skuld")).toBeVisible();

  await page.keyboard.press("q");
  await expect(page.getByLabel("Quest", { exact: true })).toBeFocused();
  await page.keyboard.type("Fix resume");
  await tabTo(/combobox "Add to"/);
  await page.keyboard.type("Skuld");
  await tabTo(/button "Add"/);   // Enter on the list itself adds the Quest on a Mac, but opens the list elsewhere
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "JOB-1 · Fix resume" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expectCards(page, "Skuld", ["Fix resume"]);

  await tabTo(/button "JOB-1: Fix resume"/);
  await page.keyboard.press("Space");
  await expect(page.getByText("JOB-1 is in Skuld, position 1 of 1.")).toBeAttached();
  await settled(page);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText(/JOB-1 is in Verdandi/)).toBeAttached();
  await page.keyboard.press("Space");
  await expectCards(page, "Verdandi", ["Fix resume"]);

  await tabTo(/button "JOB-1: Fix resume"/);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "JOB-1: Fix resume" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});
