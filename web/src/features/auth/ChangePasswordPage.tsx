import { type FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ApiError } from "../../shared/api/client";
import { useChangePassword, useLogout, useMe } from "../../shared/api/queries";
import { Button, TextField } from "../../shared/ui/controls";
import { AuthLayout } from "./AuthLayout";
import styles from "./AuthPage.module.css";

/**
 * Choose a new password (FR-AUTH-09). After an Operator reset, members land here straight after
 * logging in with their temporary password, and the rest of Norn waits until they're done.
 */
export function ChangePasswordPage() {
  const me = useMe();
  const change = useChangePassword();
  const logout = useLogout();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mismatch, setMismatch] = useState(false);

  const forced = me.data?.mustChangePassword ?? false;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (next !== confirm) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    try {
      await change.mutateAsync({ currentPassword: current, newPassword: next });
      navigate(safeReturnTo(params.get("returnTo")), { replace: true });
    } catch {
      // Shown below from change.error.
    }
  }

  const apiError = change.error instanceof ApiError ? change.error : null;
  const general = change.error && !apiError?.fieldError("currentPassword") && !apiError?.fieldError("newPassword")
    ? apiError?.message ?? "Couldn't reach Norn. Try again."
    : null;

  return (
    <AuthLayout>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <h2 className={styles.heading}>{forced ? "Choose a new password" : "Change password"}</h2>
        {forced && (
          <p className={styles.switch}>Your password was reset. Pick a new one to carry on.</p>
        )}
        {general && <div role="alert" className={styles.alert}>{general}</div>}
        <TextField
          label={forced ? "Temporary password" : "Current password"}
          type="password"
          autoComplete="current-password"
          required
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          error={apiError?.fieldError("currentPassword")}
        />
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          required
          value={next}
          onChange={(e) => setNext(e.target.value)}
          error={apiError?.fieldError("newPassword")}
          hint="At least 12 characters. A short sentence works well."
        />
        <TextField
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={mismatch ? "The two new passwords don't match." : undefined}
        />
        <Button type="submit" variant="primary" disabled={change.isPending}>
          {change.isPending ? "Saving…" : "Save new password"}
        </Button>
        {forced ? (
          <p className={styles.switch}>
            Not you?{" "}
            <button type="button" className={styles.linkButton} onClick={() => logout.mutate()}>
              Log out
            </button>
          </p>
        ) : (
          <p className={styles.switch}><Link to={safeReturnTo(params.get("returnTo"))}>Cancel</Link></p>
        )}
      </form>
    </AuthLayout>
  );
}

/** Only follow same-site paths, never an absolute URL someone put in the link. */
function safeReturnTo(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/change-password") ? value : "/";
}
