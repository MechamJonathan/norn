import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "../../test/render";
import { RegisterPage } from "./RegisterPage";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("RegisterPage (invite-only sign-up)", () => {
  it("sends the invite code and shows the API's error when it's wrong", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/registration")) return json(200, { open: true });
      if (url.endsWith("/auth/csrf")) return new Response(null, { status: 204 });
      return json(400, { title: "Validation failed", errors: { inviteCode: ["That invite code isn't valid."] } });
    });
    const user = userEvent.setup();
    renderWithApp(<RegisterPage />, { route: "/register" });

    await user.type(await screen.findByLabelText("Invite code"), "guess");
    await user.type(screen.getByLabelText("Your name"), "Someone");
    await user.type(screen.getByLabelText("Email"), "someone@example.com");
    await user.type(screen.getByLabelText("Password"), "quiet lantern by the fjord");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("That invite code isn't valid.")).toBeInTheDocument();
    const registerCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/auth/register"));
    expect(JSON.parse(String(registerCall![1]!.body))).toMatchObject({ inviteCode: "guess" });
  });

  it("says sign-up is closed when the server has no invite code", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { open: false }));
    renderWithApp(<RegisterPage />, { route: "/register" });

    expect(await screen.findByRole("heading", { name: "Sign-up is closed" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Invite code")).not.toBeInTheDocument();
  });
});
