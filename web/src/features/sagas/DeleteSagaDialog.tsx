import * as Dialog from "@radix-ui/react-dialog";
import { type FormEvent, useState } from "react";
import { ApiError } from "../../shared/api/client";
import { useDeleteSaga } from "../../shared/api/queries";
import type { SagaOverview } from "../../shared/api/types";
import { Button, GhostButton, TextField } from "../../shared/ui/controls";
import { Frame } from "../../shared/ui/Frame";
import styles from "./sagas.module.css";

/**
 * FR-SAGA-05: permanent delete, guarded by typing the Saga's name (design board, States sheet).
 * "Delete forever" stays disabled until the name matches; the API checks it again.
 */
export function DeleteSagaDialog({
  saga,
  onClose,
  onDeleted,
}: {
  saga: SagaOverview | null;
  onClose: () => void;
  onDeleted: (saga: SagaOverview) => void;
}) {
  return (
    <Dialog.Root open={saga !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog} aria-describedby="delete-saga-warning">
          {/* Re-mount for each Saga so the typed text starts empty. */}
          {saga && <DeleteForm key={saga.id} saga={saga} onClose={onClose} onDeleted={onDeleted} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function DeleteForm({ saga, onDeleted }: { saga: SagaOverview; onClose: () => void; onDeleted: (saga: SagaOverview) => void }) {
  const deleteSaga = useDeleteSaga();
  const [typed, setTyped] = useState("");
  const matches = typed.trim().toLowerCase() === saga.name.trim().toLowerCase();
  const apiError = deleteSaga.error instanceof ApiError ? deleteSaga.error : null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!matches) return;
    try {
      await deleteSaga.mutateAsync({ id: saga.id, confirmName: typed });
      onDeleted(saga);
    } catch {
      // Shown under the field.
    }
  }

  const quests = saga.questCount === 1 ? "1 Quest" : `${saga.questCount} Quests`;

  return (
    <Frame color="var(--color-danger-edge)" knots>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <Dialog.Title className={styles.title}>Delete “{saga.name}”?</Dialog.Title>
        <p id="delete-saga-warning" className={styles.warning}>
          This permanently deletes the Saga and its <strong>{quests}</strong>. It can't be undone.
          {saga.completedAt === null && " To keep it but put it away, mark it as completed instead."}
        </p>
        <TextField
          label={`Type “${saga.name}” to confirm`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          error={apiError?.fieldError("confirmName") ?? (apiError ? apiError.message : undefined)}
        />
        <div className={styles.actions}>
          <Dialog.Close asChild><GhostButton>Cancel</GhostButton></Dialog.Close>
          <Button type="submit" variant="danger" disabled={!matches || deleteSaga.isPending}>
            {deleteSaga.isPending ? "Deleting…" : "Delete forever"}
          </Button>
        </div>
      </form>
    </Frame>
  );
}
