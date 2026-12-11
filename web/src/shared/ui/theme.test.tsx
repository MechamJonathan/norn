import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TopBar } from "../../app/TopBar";
import { renderWithApp } from "../../test/render";
import { applyTheme, getTheme, setTheme } from "./theme";

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("theme", () => {
  it("defaults to Norse and ignores unknown saved values", () => {
    expect(getTheme()).toBe("norse");
    localStorage.setItem("norn.theme", "neon");
    expect(getTheme()).toBe("norse");
  });

  it("remembers the choice and puts it on <html>", () => {
    setTheme("candlelit");
    expect(localStorage.getItem("norn.theme")).toBe("candlelit");
    expect(document.documentElement.dataset.theme).toBe("candlelit");

    delete document.documentElement.dataset.theme;
    applyTheme(); // what main.tsx does on the next visit
    expect(document.documentElement.dataset.theme).toBe("candlelit");
  });

  it("can be switched from the account menu", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const body = String(input).endsWith("/auth/me")
        ? { id: "1", email: "me@example.com", displayName: "Me", timeZone: "UTC" }
        : [];
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    });
    const user = userEvent.setup();
    renderWithApp(<TopBar />);

    await user.click(screen.getByRole("button", { name: /^Account/ }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Candlelit" }));

    expect(document.documentElement.dataset.theme).toBe("candlelit");
    expect(localStorage.getItem("norn.theme")).toBe("candlelit");
  });
});
