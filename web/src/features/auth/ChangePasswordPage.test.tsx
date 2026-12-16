import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "../../test/render";
import { ChangePasswordPage } from "./ChangePasswordPage";

const me = { id: "m1", email: "a@example.com", displayName: "A", timeZone: "UTC", mustChangePassword: true };

function mockApi(onChange: (body: unknown) => Response) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/auth/csrf")) return new Response(null, { status: 204 });
    if (url.endsWith("/auth/me")) return Response.json(me);
    if (url.endsWith("/auth/change-password")) return onChange(JSON.parse(String(init?.body)));
    return new Response(null, { status: 404 });
  });
}

describe("ChangePasswordPage (FR-AUTH-09)", () => {
  it("asks for a new password after a reset and sends the change", async () => {
    let sent: unknown;
    mockApi((body) => {
      sent = body;
      return Response.json({ ...me, mustChangePassword: false });
    });
    const user = userEvent.setup();
    renderWithApp(<ChangePasswordPage />, { route: "/change-password" });

    expect(await screen.findByRole("heading", { name: "Choose a new password" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Temporary password"), "abcde-fghjk-mnpqr-stuvw");
    await user.type(screen.getByLabelText("New password"), "a fresh new passphrase");
    await user.type(screen.getByLabelText("Confirm new password"), "a fresh new passphrase");
    await user.click(screen.getByRole("button", { name: "Save new password" }));

    await vi.waitFor(() =>
      expect(sent).toEqual({ currentPassword: "abcde-fghjk-mnpqr-stuvw", newPassword: "a fresh new passphrase" }));
  });

  it("catches mismatched new passwords before sending anything", async () => {
    const change = vi.fn(() => Response.json(me));
    mockApi(change);
    const user = userEvent.setup();
    renderWithApp(<ChangePasswordPage />, { route: "/change-password" });

    await user.type(await screen.findByLabelText("Temporary password"), "abcde-fghjk-mnpqr-stuvw");
    await user.type(screen.getByLabelText("New password"), "a fresh new passphrase");
    await user.type(screen.getByLabelText("Confirm new password"), "a different passphrase");
    await user.click(screen.getByRole("button", { name: "Save new password" }));

    expect(await screen.findByText("The two new passwords don't match.")).toBeInTheDocument();
    expect(change).not.toHaveBeenCalled();
  });

  it("shows the API's message for a wrong temporary password", async () => {
    mockApi(() => new Response(JSON.stringify({
      title: "One or more validation errors occurred.", status: 400,
      errors: { currentPassword: ["That isn't your current password."] },
    }), { status: 400, headers: { "content-type": "application/problem+json" } }));
    const user = userEvent.setup();
    renderWithApp(<ChangePasswordPage />, { route: "/change-password" });

    await user.type(await screen.findByLabelText("Temporary password"), "wrong-wrong-wrong-wrong");
    await user.type(screen.getByLabelText("New password"), "a fresh new passphrase");
    await user.type(screen.getByLabelText("Confirm new password"), "a fresh new passphrase");
    await user.click(screen.getByRole("button", { name: "Save new password" }));

    expect(await screen.findByText("That isn't your current password.")).toBeInTheDocument();
  });
});
