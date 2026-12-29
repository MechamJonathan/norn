import { type Locator, type Page, test as base, expect } from "@playwright/test";
import { Api, type Credentials } from "./api.ts";

type Fixtures = {
  /** The API, as whoever the page is signed in as. */
  api: Api;
  /** A new member, already signed in. */
  member: Credentials;
  /** Fails the test if the page broke behind the scenes. */
  noPageErrors: void;
};

export const test = base.extend<Fixtures>({
  api: async ({ context }, use) => use(new Api(context.request)),
  member: async ({ api }, use) => use(await api.register()),
  noPageErrors: [async ({ context }, use) => {
    const problems: string[] = [];
    context.on("weberror", (error) => {
      const text = String(error.error());
      if (!text.includes("due to access control checks")) problems.push(text);   // how WebKit reports a request cut off by a reload
    });
    // Anything the production security headers block, which development never shows (design §8.6).
    await context.exposeFunction("reportBlocked", (what: string) => problems.push(`Blocked by the Content-Security-Policy: ${what}`));
    await context.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (event) => {
        if (event.target instanceof HTMLSelectElement) return;   // WebKit blocks a style it puts inside every <select> itself
        const where = event.target instanceof Element ? event.target.outerHTML.slice(0, 200) : event.sourceFile;
        (window as unknown as { reportBlocked(what: string): void }).reportBlocked(`${event.violatedDirective} ${event.blockedURI} ${where}`);
      });
    });
    await use();
    expect(problems, "errors in the page").toEqual([]);
  }, { auto: true }],
});

export { expect };

/** A board column or the Backlog, by its Norse name. */
export const column = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

/** The button on a Quest's card that opens it, on the board or in the Backlog. */
export const card = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^[A-Z]+-\\d+: ${title}$`) });

/** The whole card: title, priority, due date and so on. */
export const wholeCard = (page: Page, title: string) => page.getByRole("listitem").filter({ has: card(page, title) });

/** Checks a column's cards on screen, top to bottom. */
export async function expectCards(page: Page, name: string, titles: string[]) {
  const cards = column(page, name).locator("[aria-roledescription='draggable Quest']");
  await expect.poll(() => cards.evaluateAll((all) => all.map((c) => c.getAttribute("aria-label")!.replace(/^[A-Z]+-\d+: /, "")))).toEqual(titles);
}

/** Chooses from a card's "Move to…" menu, e.g. "Verdandi · top". */
export async function moveTo(page: Page, questKey: string, destination: string) {
  await page.getByRole("button", { name: `Move ${questKey} to…` }).click();
  await page.getByRole("menuitem", { name: destination }).click();
}

/** Waits until the page has drawn its latest state and nothing is sliding or fading. */
export async function settled(page: Page) {
  await page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    await frame();
    await frame();
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})));   // one cut short is finished too
  });
}

/** Drags with the mouse: picks `from` up and drops it at a point in `to` (0 is its top edge, 1 its bottom). */
export async function drag(page: Page, from: Locator, to: Locator, at = 0.5) {
  await settled(page);
  const start = (await from.boundingBox())!;
  const end = (await to.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height * at, { steps: 15 });
  await settled(page);   // a person sees where it will land before letting go
  await page.mouse.up();
  await settled(page);
}

export async function signIn(page: Page, { email, password }: Pick<Credentials, "email" | "password">) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: /^Account:/ }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page).toHaveURL("/login");   // not back to the last person's page
}
