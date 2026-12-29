import { randomUUID } from "node:crypto";
import { type APIRequestContext, expect } from "@playwright/test";

export type Status = "backlog" | "skuld" | "verdandi" | "urd";
export type Saga = { id: string; key: string; name: string };
export type Quest = { id: string; key: string; title: string; status: Status; completedAt: string | null };
type Card = { id: string; title: string };

/** Matches NORN_INVITE_CODE in test.env. */
export const INVITE_CODE = "e2e-invite";

export type Credentials = { email: string; password: string; displayName: string };

export const newMember = (): Credentials => ({ email: `e2e-${randomUUID()}@example.com`, password: randomUUID(), displayName: "Astrid Test" });

/**
 * Talks to Norn's API as the browser's member (it shares the page's cookies). Tests use it to set the scene, and to
 * check what was really saved; what they're testing happens in the page (design §12.2).
 */
export class Api {
  constructor(private readonly request: APIRequestContext) {}

  /** Signs up a new member, in UTC like the test browsers, and signs the page in. */
  async register(member: Credentials = newMember()): Promise<Credentials> {
    await this.request.get("/api/v1/auth/csrf");
    await this.send("post", "/auth/register", { ...member, timeZone: "UTC", inviteCode: INVITE_CODE });
    return member;
  }

  saga(name: string, key: string): Promise<Saga> {
    return this.send("post", "/sagas", { name, key });
  }

  quest(saga: Saga, title: string, rest: { status?: Status; priority?: string; dueDate?: string; description?: string } = {}): Promise<Quest> {
    return this.send("post", `/sagas/${saga.id}/quests`, { status: "skuld", ...rest, title });
  }

  task(quest: Quest, title: string): Promise<{ id: string }> {
    return this.send("post", `/quests/${quest.id}/tasks`, { title });
  }

  note(quest: Quest, body: string): Promise<{ id: string }> {
    return this.send("post", `/quests/${quest.id}/log`, { body });
  }

  /** Adds Quests so the column reads in this order, top to bottom (each new Quest goes on top). */
  async column(saga: Saga, status: Status, titles: string[]): Promise<Quest[]> {
    const quests: Quest[] = [];
    for (const title of titles.toReversed()) quests.unshift(await this.quest(saga, title, { status }));
    return quests;
  }

  getQuest(id: string): Promise<Quest> {
    return this.send("get", `/quests/${id}`);
  }

  /** The saved titles in a column, top to bottom. */
  async titles(saga: Saga, status: Status): Promise<string[]> {
    if (status === "backlog") {
      const backlog = await this.send<{ quests: Card[] }>("get", `/sagas/${saga.id}/backlog`);
      return backlog.quests.map((q) => q.title);
    }
    const board = await this.send<{ columns: { status: Status; quests: Card[] }[] }>("get", `/sagas/${saga.id}/board`);
    return board.columns.find((c) => c.status === status)!.quests.map((q) => q.title);
  }

  /** The member's date, plus some days, as the server sees it: "2026-12-28". */
  async day(plus = 0): Promise<string> {
    const { today } = await this.send<{ today: string }>("get", "/today");
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + plus);
    return date.toISOString().slice(0, 10);
  }

  private async send<T>(method: "get" | "post", path: string, data?: unknown): Promise<T> {
    const { cookies } = await this.request.storageState();
    const token = cookies.find((c) => c.name === "XSRF-TOKEN")?.value;
    const response = await this.request[method](`/api/v1${path}`, {
      data,
      headers: token ? { "X-XSRF-TOKEN": decodeURIComponent(token) } : {},
    });
    expect(response.ok(), `${method.toUpperCase()} ${path} → ${response.status()} ${await response.text()}`).toBe(true);
    return response.json() as Promise<T>;
  }
}
