import { type FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ApiError } from "../../shared/api/client";
import { useLogin } from "../../shared/api/queries";
import { Button, TextField } from "../../shared/ui/controls";
import { AuthLayout } from "./AuthLayout";
import styles from "./AuthPage.module.css";

/** FR-AUTH-02: log in. Errors use the API's single, non-revealing message. */
export function LoginPage() {
  const login = useLogin();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await login.mutateAsync({ email, password });
      navigate(safeReturnTo(params.get("returnTo")), { replace: true });   // FR-AUTH-04
    } catch {
      // Shown below from login.error.
    }
  }

  const error = login.error instanceof ApiError ? login.error.message : login.error ? "Couldn't reach Norn. Try again." : null;

  return (
    <AuthLayout>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <h2 className={styles.heading}>Sign in</h2>
        {error && <div role="alert" className={styles.alert}>{error}</div>}
        <TextField label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextField label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button type="submit" variant="primary" disabled={login.isPending}>
          {login.isPending ? "Signing in…" : "Sign in"}
        </Button>
        <p className={styles.switch}>
          New here? <Link to="/register">Create an account</Link>
        </p>
      </form>
    </AuthLayout>
  );
}

/** Only follow same-site paths, never an absolute URL someone put in the link. */
function safeReturnTo(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}
