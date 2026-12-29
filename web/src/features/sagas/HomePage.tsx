import { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { useSagas } from "../../shared/api/queries";
import { Button } from "../../shared/ui/controls";
import { RUNES } from "../../shared/ui/runes";
import { lastSagaKey, rememberSaga } from "./lastSaga";
import { NewSagaDialog } from "./NewSagaDialog";
import styles from "./sagas.module.css";

/**
 * "/" opens the Today view (FR-TODAY-04), and "/board" the board of the Saga used last (FR-SAGA-02).
 * With no Sagas yet, both invite the member to create the first one (FR-AUTH-01).
 */
export function HomePage({ opens }: { opens: "today" | "board" }) {
  const sagas = useSagas();
  const navigate = useNavigate();
  const [dialogOpen, setDialogOpen] = useState(false);

  if (sagas.isPending) return null;
  if (sagas.data && sagas.data.length > 0) {
    // The dialog is open when they've just created their first Saga here: show them its board.
    if (opens === "today" && !dialogOpen) return <Navigate to="/today" replace />;
    const remembered = sagas.data.find((s) => s.key === lastSagaKey());
    return <Navigate to={`/s/${(remembered ?? sagas.data[0]).key}/board`} replace />;
  }

  return (
    <main className={styles.onboarding}>
      <div className={styles.onboardingRunes} aria-hidden="true">
        <span>{RUNES.skuld}</span><span>{RUNES.verdandi}</span><span>{RUNES.urd}</span>
      </div>
      <h1 className={styles.onboardingTitle}>Your story hasn't started</h1>
      <p className={styles.onboardingText}>
        A <strong>Saga</strong> groups related work, like "Job search" or "Thesis". Create one, then add Quests and move
        them from <strong>Skuld</strong> (to do) through <strong>Verdandi</strong> (in progress) to <strong>Urd</strong> (done).
      </p>
      <Button variant="primary" onClick={() => setDialogOpen(true)}>Create your first Saga</Button>
      <NewSagaDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onCreated={(saga) => {
          rememberSaga(saga.key);
          navigate(`/s/${saga.key}/board`);
        }}
      />
    </main>
  );
}
