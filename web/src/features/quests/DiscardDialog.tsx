import * as Dialog from "@radix-ui/react-dialog";
import { Button, GhostButton } from "../../shared/ui/controls";
import { Frame } from "../../shared/ui/Frame";
import { useReturnFocus } from "../../shared/ui/returnFocus";
import styles from "../sagas/sagas.module.css";

/** Asked when the Quest window is closed with edits in it. Escape, or clicking away, keeps editing. */
export function DiscardDialog({ open, onKeep, onDiscard }: { open: boolean; onKeep: () => void; onDiscard: () => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onKeep()}>
      {open && <Question onKeep={onKeep} onDiscard={onDiscard} />}
    </Dialog.Root>
  );
}

function Question({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  const returnFocus = useReturnFocus();   // to the field being typed in

  return (
    <Dialog.Portal>
      {/* Above the Quest window (41), so that dims too. */}
      <Dialog.Overlay className={styles.overlay} style={{ zIndex: 42 }} />
      <Dialog.Content
        className={styles.dialog}
        style={{ zIndex: 43 }}
        role="alertdialog"
        aria-describedby="discard-warning"
        onCloseAutoFocus={returnFocus}
      >
        <Frame knots>
          <div className={styles.form}>
            <Dialog.Title className={styles.title}>Discard changes?</Dialog.Title>
            <p id="discard-warning" className={styles.warning}>What you typed in this Quest hasn't been saved.</p>
            <div className={styles.actions}>
              {/* First, so it has the focus: pressing Enter by reflex loses nothing. */}
              <GhostButton onClick={onKeep}>Keep editing</GhostButton>
              <Button variant="danger" onClick={onDiscard}>Discard</Button>
            </div>
          </div>
        </Frame>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
