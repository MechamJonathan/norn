import { execFileSync } from "node:child_process";
import { INVITE_CODE, newMember } from "../support/api.ts";
import { column, expect, signIn, signOut, test } from "../support/test.ts";

test("signs up, and is invited to create a first Saga", { tag: ["@FR-AUTH-01", "@FR-SAGA-01"] }, async ({ page }) => {
  const { email, password, displayName } = newMember();
  await page.goto("/register");
  await page.getByLabel("Invite code").fill(INVITE_CODE);
  await page.getByLabel("Your name").fill(displayName);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Password must be 12")).toBeVisible();

  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("heading", { name: "Your story hasn't started" })).toBeVisible();
  await page.getByRole("button", { name: "Create your first Saga" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Job search");
  await expect(page.getByLabel("Key", { exact: true })).toHaveValue("JS");   // suggested, and editable
  await page.getByLabel("Key", { exact: true }).fill("job");
  await page.getByRole("button", { name: "Create Saga" }).click();

  await expect(page).toHaveURL("/s/JOB/board");
  await expect(column(page, "Skuld")).toBeVisible();
});

test("asks for a login, then returns to the page that was asked for", { tag: ["@FR-AUTH-02", "@FR-AUTH-04"] }, async ({ page, api, member }) => {
  await api.saga("Job search", "JOB");
  await page.goto("/");
  await signOut(page);

  await page.goto("/s/JOB/backlog");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await signIn(page, { ...member, password: "not the password" });
  await expect(page.getByRole("alert")).toHaveText("Email or password is incorrect.");

  await signIn(page, member);
  await expect(page).toHaveURL("/s/JOB/backlog");
  await expect(column(page, "Backlog")).toBeVisible();
});

test("opens on Today, and shows nothing after logging out", { tag: ["@FR-AUTH-03", "@FR-TODAY-04"] }, async ({ page, api, member }) => {
  const saga = await api.saga("Job search", "JOB");
  await api.quest(saga, "Private plans", { status: "verdandi" });
  await page.goto("/");
  await signOut(page);
  await signIn(page, member);
  await expect(page).toHaveURL("/today");
  await expect(page.getByText("Private plans")).toBeVisible();

  await page.getByRole("link", { name: "Quest Board" }).click();
  await expect(column(page, "Verdandi")).toContainText("Private plans");
  await signOut(page);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByText("Private plans")).toBeHidden();
});

test("changes the time zone, which moves what's due today", { tag: ["@FR-AUTH-06", "@FR-TODAY-02"] }, async ({ page, api, member: _ }) => {
  const saga = await api.saga("Job search", "JOB");
  async function useTimeZone(zone: string) {
    await page.goto("/settings");
    await page.getByLabel("Time zone").selectOption(zone);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  }

  // Kiritimati is 25 hours ahead of Pago Pago, so it's always a later day there.
  await useTimeZone("Pacific/Pago_Pago");
  await api.quest(saga, "Pay rent", { dueDate: await api.day() });
  await page.goto("/today");
  await expect(page.getByRole("region", { name: "Due today" })).toContainText("Pay rent");

  await useTimeZone("Pacific/Kiritimati");
  await page.goto("/today");
  await expect(page.getByRole("region", { name: "Overdue" })).toContainText("Pay rent");
});

test("gets back in after the Operator resets the password", { tag: "@FR-AUTH-09" }, async ({ page, api, member }) => {
  await api.saga("Job search", "JOB");
  await page.goto("/today");
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();

  // The same command the runbook gives, on the test stack.
  const output = execFileSync("npm", ["run", "-s", "stack", "--", "exec", "-T", "api", "dotnet", "Norn.Api.dll", "reset-password", "--email", member.email], { encoding: "utf8" });
  const temporary = /Temporary password:\s+(\S+)/.exec(output)![1]!;

  await page.context().clearCookies();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await signIn(page, { ...member, password: temporary });

  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  const { password } = newMember();
  await page.getByLabel("Temporary password").fill(temporary);
  await page.getByLabel("New password", { exact: true }).fill(password);
  await page.getByLabel("Confirm new password").fill(password);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
});
