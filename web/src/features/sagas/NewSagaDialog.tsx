import * as Dialog from "@radix-ui/react-dialog";
import { type FormEvent, useState } from "react";
import { ApiError } from "../../shared/api/client";
import { useCreateSaga } from "../../shared/api/queries";
import type { Saga } from "../../shared/api/types";
import { Button, GhostButton, TextField } from "../../shared/ui/controls";
import { Frame } from "../../shared/ui/Frame";
import styles from "./sagas.module.css";

/** Suggests a 2–5 letter key from a name: "Job search" → "JS", "Home" → "HOME" (FR-SAGA-01). */
// oxlint-disable-next-line react/only-export-components
export function suggestKey(name: string): string {
  const words = name.toUpperCase().replace(/[^A-Z ]/g, "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0].slice(0, 4);
  return words.map((w) => w[0]).join("").slice(0, 5);
}

export function NewSagaDialog({
  open,
  onOpenChange,
  onCreated,
  intro,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (saga: Saga) => void;
  /** Why a Saga is needed first, when the member was on their way to something else. */
  intro?: string;
}) {
  const createSaga = useCreateSaga();
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [keyEdited, setKeyEdited] = useState(false);

  const effectiveKey = keyEdited ? key : suggestKey(name);
  const apiError = createSaga.error instanceof ApiError ? createSaga.error : null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      const saga = await createSaga.mutateAsync({ name, key: effectiveKey });
      setName("");
      setKey("");
      setKeyEdited(false);
      onCreated(saga);
    } catch {
      // Field errors are shown in the form.
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog} aria-describedby={undefined}>
          <Frame knots>
            <form className={styles.form} onSubmit={onSubmit} noValidate>
              <Dialog.Title className={styles.title}>New Saga</Dialog.Title>
              {intro && <p className={styles.intro}>{intro}</p>}
              <TextField label="Name" placeholder="Job search" value={name}
                onChange={(e) => setName(e.target.value)} error={apiError?.fieldError("name")} />
              <TextField label="Key" placeholder="JOB" value={effectiveKey} maxLength={5}
                onChange={(e) => { setKey(e.target.value.toUpperCase()); setKeyEdited(true); }}
                error={apiError?.fieldError("key")}
                hint={effectiveKey ? `Quests will be numbered ${effectiveKey}-1, ${effectiveKey}-2… The key can't change later.` : "2–5 letters."} />
              <div className={styles.actions}>
                <Dialog.Close asChild><GhostButton>Cancel</GhostButton></Dialog.Close>
                <Button type="submit" variant="primary" disabled={createSaga.isPending}>Create Saga</Button>
              </div>
            </form>
          </Frame>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
