import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ApiError } from "../../shared/api/client";
import { useRegister, useRegistrationStatus } from "../../shared/api/queries";
import { Button, TextField } from "../../shared/ui/controls";
import { AuthLayout } from "./AuthLayout";
import styles from "./AuthPage.module.css";

/** FR-AUTH-01: create an account; the timezone comes from the browser (changeable later). */
export function RegisterPage() {
  const register = useRegister();
  const status = useRegistrationStatus();
  const navigate = useNavigate();
  const [inviteCode, setInviteCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await register.mutateAsync({
        displayName,
        email,
        password,
        inviteCode,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      navigate("/", { replace: true });
    } catch {
      // Field errors are shown below.
    }
  }

  const apiError = register.error instanceof ApiError ? register.error : null;
  const hasFieldErrors = apiError !== null && Object.keys(apiError.errors).length > 0;
  const generalError = register.error && !hasFieldErrors ? (apiError?.message ?? "Couldn't reach Norn. Try again.") : null;

  if (status.data && !status.data.open) {
    return (
      <AuthLayout>
        <div className={styles.form}>
          <h2 className={styles.heading}>Sign-up is closed</h2>
          <p className={styles.switch}>New accounts aren't being created right now.</p>
          <p className={styles.switch}><Link to="/login">Back to sign in</Link></p>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <h2 className={styles.heading}>Create account</h2>
        <TextField label="Invite code" autoComplete="off" required value={inviteCode}
          onChange={(e) => setInviteCode(e.target.value)} error={apiError?.fieldError("inviteCode")}
          hint="Norn is invite-only. Ask the person who invited you for the code." />
        {generalError && <div role="alert" className={styles.alert}>{generalError}</div>}
        <TextField label="Your name" autoComplete="name" required value={displayName}
          onChange={(e) => setDisplayName(e.target.value)} error={apiError?.fieldError("displayName")} />
        <TextField label="Email" type="email" autoComplete="email" required value={email}
          onChange={(e) => setEmail(e.target.value)} error={apiError?.fieldError("email")} />
        <TextField label="Password" type="password" autoComplete="new-password" required value={password}
          onChange={(e) => setPassword(e.target.value)} error={apiError?.fieldError("password")}
          hint="At least 12 characters. A short sentence works well." />
        <Button type="submit" variant="primary" disabled={register.isPending}>
          {register.isPending ? "Creating…" : "Create account"}
        </Button>
        <p className={styles.switch}>
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
