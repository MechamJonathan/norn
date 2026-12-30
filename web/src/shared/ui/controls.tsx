import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, useId } from "react";
import { Chevron } from "./Chevron";
import styles from "./controls.module.css";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "accent" | "danger";
};

/** The chamfered button from the design board. */
export function Button({ variant = "default", className, children, type = "button", ...rest }: ButtonProps) {
  const classes = [styles.button, variant !== "default" && styles[variant], className].filter(Boolean).join(" ");
  return (
    <button type={type} className={classes} {...rest}>
      <span>{children}</span>
    </button>
  );
}

/** A text-only button for secondary actions ("Cancel", "Move to…"). */
export function GhostButton({ className, type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={[styles.ghost, className].filter(Boolean).join(" ")} {...rest} />;
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: ReactNode;
};

/** A labelled input with an optional error. The label is a real <label> (NFR-A11Y). */
export function TextField({ label, error, hint, id, ...rest }: FieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const messageId = `${inputId}-message`;
  return (
    <div className={styles.field}>
      <label htmlFor={inputId} className={styles.label}>{label}</label>
      <input
        id={inputId}
        className={styles.input}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? messageId : undefined}
        {...rest}
      />
      {error ? (
        <span id={messageId} className={styles.error}>{error}</span>
      ) : hint ? (
        <span id={messageId} className={styles.hint}>{hint}</span>
      ) : null}
    </div>
  );
}

/** A dropdown in the same style as the text fields, with the arrow that says it opens. Give it a label of its own. */
export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={styles.select}>
      <select className={[styles.input, className].filter(Boolean).join(" ")} {...rest} />
      <Chevron />
    </span>
  );
}
