import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "../../app/AppShell";
import type { Hero, Me } from "../../shared/api/types";
import { renderWithApp } from "../../test/render";
import { StatusBar } from "../board/StatusBar";
import { HeroPage } from "../hero/HeroPage";
import { SettingsPage } from "./SettingsPage";

const astrid: Me = {
  id: "m1", email: "astrid@example.com", displayName: "Astrid", timeZone: "America/Denver", mustChangePassword: false,
  showProgressBar: true, showQuestComplete: true, showHero: true,
};
const hero: Hero = {
  level: 3, rank: "Peasant", stage: 1, character: "male", xp: 100, levelXp: 80, nextLevelXp: 120, questsCompleted: 10, sagasCompleted: 0,
};

/** Keeps one member's settings, like the server: names are trimmed, and `refuse` answers with an error instead. */
function mockApi(start: Partial<Me> = {}) {
  let me = { ...astrid, ...start };
  const patches: Partial<Me>[] = [];
  const server: { refuse: null | (() => Response) } = { refuse: null };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/auth/me") && init?.method === "PATCH") {
      const patch = JSON.parse(String(init.body)) as Partial<Me>;
      patches.push(patch);
      if (server.refuse) return server.refuse();
      me = { ...me, ...patch };
      me.displayName = me.displayName.trim();
      return Response.json(me);
    }
    if (url.endsWith("/auth/me")) return Response.json(me);
    if (url.endsWith("/hero")) return Response.json(hero);
    if (url.endsWith("/sagas")) return Response.json([]);
    return Response.json(null);
  });
  return { patches, server };
}

const Where = () => <p>at {useLocation().pathname}</p>;

function renderAt(route: string) {
  renderWithApp(
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/settings" element={<><SettingsPage /><StatusBar done={3} total={9} /></>} />
        <Route path="/hero" element={<HeroPage />} />
        <Route path="*" element={<Where />} />
      </Route>
    </Routes>,
    { route },
  );
  return userEvent.setup();
}

const nameField = () => screen.findByRole("textbox", { name: "Display name" });
const save = () => screen.getByRole("button", { name: "Save" });

describe("SettingsPage (FR-AUTH-06)", () => {
  it("saves a new name and time zone, sending only what changed", async () => {
    const { patches } = mockApi();
    const user = renderAt("/settings");

    const name = await nameField();
    expect(name).toHaveValue("Astrid");
    expect(save()).toBeDisabled();   // nothing to save yet

    await user.clear(name);
    await user.type(name, "  Astrid the Bold ");
    await user.click(save());
    await waitFor(() => expect(name).toHaveValue("Astrid the Bold"));
    expect(await screen.findByText("Saved")).toBeInTheDocument();

    const zone = screen.getByRole("combobox", { name: "Time zone" });
    expect(zone).toHaveValue("America/Denver");
    await user.selectOptions(zone, "Europe/London");
    await user.click(save());
    await waitFor(() => expect(save()).toBeDisabled());

    expect(patches).toEqual([{ displayName: "  Astrid the Bold " }, { timeZone: "Europe/London" }]);
  });

  it("offers this device's time zone when it's a different one", async () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone: "Asia/Tokyo" } as Intl.ResolvedDateTimeFormatOptions);
    const { patches } = mockApi();
    const user = renderAt("/settings");

    const useDevice = await screen.findByRole("button", { name: "Use this device's time zone (Tokyo)" });
    await user.click(useDevice);
    expect(screen.getByRole("combobox", { name: "Time zone" })).toHaveValue("Asia/Tokyo");
    expect(useDevice).not.toBeInTheDocument();

    await user.click(save());
    await waitFor(() => expect(patches).toEqual([{ timeZone: "Asia/Tokyo" }]));
  });

  it("shows why a name was refused and keeps what was typed", async () => {
    const { server } = mockApi();
    server.refuse = () => Response.json({ title: "Invalid", errors: { displayName: ["Display name must be 1–80 characters."] } }, { status: 400 });
    const user = renderAt("/settings");

    const name = await nameField();
    await user.clear(name);
    await user.click(save());

    expect(await screen.findByText("Display name must be 1–80 characters.")).toBeInTheDocument();
    expect(name).toHaveValue("");
  });

  it("switches the hero off everywhere, and back on", async () => {
    const { patches } = mockApi();
    const user = renderAt("/settings");
    const toolBar = await screen.findByRole("navigation", { name: "Tools" });
    expect(await screen.findByText("Lv. 3")).toBeInTheDocument();

    const heroSwitch = await screen.findByRole("switch", { name: "Hero" });
    expect(heroSwitch).toBeChecked();
    await user.click(heroSwitch);

    expect(heroSwitch).not.toBeChecked();
    expect(within(toolBar).queryByRole("link", { name: "Hero" })).not.toBeInTheDocument();
    expect(screen.queryByText("Lv. 3")).not.toBeInTheDocument();

    await user.click(heroSwitch);
    expect(await screen.findByText("Lv. 3")).toBeInTheDocument();
    await waitFor(() => expect(patches).toEqual([{ showHero: false }, { showHero: true }]));
  });

  it("sends an old link to the Hero page home while the hero is off", async () => {
    mockApi({ showHero: false });
    renderAt("/hero");
    expect(await screen.findByText("at /")).toBeInTheDocument();
  });

  it("hides the progress bar but keeps the date", async () => {
    mockApi();
    const user = renderAt("/settings");
    expect(await screen.findByText("3 / 9")).toBeInTheDocument();

    await user.click(await screen.findByRole("switch", { name: "Saga progress bar" }));
    expect(screen.queryByText("3 / 9")).not.toBeInTheDocument();
    expect(screen.getByText(/dagr/)).toBeInTheDocument();
  });

  it("puts a switch back and says so when it couldn't be saved", async () => {
    const { server } = mockApi();
    server.refuse = () => Response.json({ title: "Server error" }, { status: 500 });
    const user = renderAt("/settings");

    const heroSwitch = await screen.findByRole("switch", { name: "Hero" });
    await user.click(heroSwitch);
    expect(await screen.findByText("Couldn't save")).toBeInTheDocument();
    expect(heroSwitch).toBeChecked();
  });
});
