import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "../../test/render";
import { LoginPage } from "./LoginPage";

describe("LoginPage", () => {
  it("shows the API's single 'incorrect' message when login fails (FR-AUTH-02)", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      String(input).endsWith("/auth/csrf")
        ? new Response(null, { status: 204 })
        : new Response(JSON.stringify({ title: "Email or password is incorrect.", status: 401 }), {
            status: 401,
            headers: { "content-type": "application/problem+json" },
          }),
    );
    const user = userEvent.setup();
    renderWithApp(<LoginPage />, { route: "/login" });

    await user.type(screen.getByLabelText("Email"), "someone@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong password here");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
  });
});
