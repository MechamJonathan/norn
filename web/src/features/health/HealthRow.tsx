import type { HealthState } from "./useHealth";
import styles from "./HealthRow.module.css";

const LABELS: Record<HealthState, string> = {
  checking: "Checking…",
  healthy: "Healthy",
  unhealthy: "Unreachable",
};

/** One line of the status panel. State is shown as a word *and* a mark, never colour alone (NFR-A11Y-03). */
export function HealthRow({ name, state }: { name: string; state: HealthState }) {
  return (
    <div className={styles.row}>
      <dt className={styles.name}>{name}</dt>
      <dd className={`${styles.state} ${styles[state]}`}>
        <span className={styles.mark} aria-hidden="true" />
        {LABELS[state]}
      </dd>
    </div>
  );
}
