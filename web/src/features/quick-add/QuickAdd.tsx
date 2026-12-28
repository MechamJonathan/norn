import * as Dialog from "@radix-ui/react-dialog";
import { type Dispatch, type FormEvent, type SetStateAction, useRef, useState } from "react";
import { Link } from "react-router";
import { ApiError } from "../../shared/api/client";
import { useCreateQuest, useSagas } from "../../shared/api/queries";
import { BOARD_STATUSES, type Quest, type QuestStatus, type Saga, STATUS_LABELS } from "../../shared/api/types";
import { Button, GhostButton, TextField } from "../../shared/ui/controls";
import controlStyles from "../../shared/ui/controls.module.css";
import { Frame } from "../../shared/ui/Frame";
import { lastSagaKey, rememberSaga } from "../sagas/lastSaga";
import { NewSagaDialog } from "../sagas/NewSagaDialog";
import sagaStyles from "../sagas/sagas.module.css";
import styles from "./QuickAdd.module.css";

const DESTINATIONS: QuestStatus[] = ["backlog", ...BOARD_STATUSES];

/**
 * Quick add: capture a Quest from any screen (FR-QUICK-01, 02). It opens from the tool bar or with Q.
 * Someone with no Sagas yet names their first one, then carries on here.
 */
export function QuickAdd({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const sagas = useSagas();
  // Kept while closed, so Escape never loses a half-typed thought.
  const [title, setTitle] = useState("");

  if (sagas.data?.length === 0) {
    return (
      <NewSagaDialog
        open={open}
        onOpenChange={onOpenChange}
        intro="Every Quest belongs to a Saga, like “Job search” or “Thesis”. Name your first one, then add your Quest."
        onCreated={(saga) => rememberSaga(saga.key)}   // the list now has a Saga, so Quick add takes over
      />
    );
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {open && <QuickAddWindow sagas={sagas.data} failed={sagas.isError} title={title} setTitle={setTitle} onClose={() => onOpenChange(false)} />}
    </Dialog.Root>
  );
}

type WindowProps = {
  sagas: Saga[] | undefined;
  failed: boolean;
  title: string;
  setTitle: Dispatch<SetStateAction<string>>;
  onClose: () => void;
};

function QuickAddWindow({ sagas, failed, title, setTitle, onClose }: WindowProps) {
  // The Saga used last, until another is picked.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [lastKey] = useState(lastSagaKey);
  const saga = sagas?.find((s) => s.id === pickedId) ?? sagas?.find((s) => s.key === lastKey) ?? sagas?.[0];
  const [status, setStatus] = useState<QuestStatus>("backlog");

  const createQuest = useCreateQuest(saga?.id ?? "none");
  const [added, setAdded] = useState<{ quest: Quest; saga: Saga } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Closing returns focus to where the member was, unless they left by following the link.
  const [cameFrom] = useState(() => document.activeElement);
  const followedLink = useRef(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const submitted = title.trim();
    if (!submitted || !saga) return;
    // Clear straight away and keep focus, so the next Quest can be typed immediately.
    setTitle("");
    setError(null);
    try {
      setAdded({ quest: await createQuest.mutateAsync({ title: submitted, status }), saga });
    } catch (e) {
      setAdded(null);
      setTitle((current) => current || submitted);   // put it back, unless the next one is already being typed
      const reason = e instanceof ApiError ? e.fieldError("title") : undefined;
      setError(`Couldn't add “${submitted}”. ${reason ?? "Try again."}`);
    }
  }

  return (
    <Dialog.Portal>
      <Dialog.Overlay className={sagaStyles.overlay} />
      <Dialog.Content
        className={sagaStyles.dialog}
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (!followedLink.current && cameFrom instanceof HTMLElement) cameFrom.focus();
        }}
      >
        <Frame knots>
          <form className={sagaStyles.form} onSubmit={onSubmit} noValidate>
            <Dialog.Title className={sagaStyles.title}>Quick add</Dialog.Title>
            {/* First in the window, so it gets the cursor when the window opens. */}
            <TextField
              label="Quest"
              placeholder="What needs doing?"
              value={title}
              maxLength={200}
              autoComplete="off"
              onChange={(e) => setTitle(e.target.value)}
              error={error ?? (failed && !sagas ? "Couldn't load your Sagas. Refresh to try again." : undefined)}
              hint="Enter adds it and keeps this open for the next one. Esc closes."
            />
            <div className={styles.row}>
              <div className={controlStyles.field}>
                <label htmlFor="quick-add-saga" className={controlStyles.label}>Saga</label>
                <select id="quick-add-saga" className={controlStyles.input} value={saga?.id ?? ""} onChange={(e) => setPickedId(e.target.value)}>
                  {sagas?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className={controlStyles.field}>
                <label htmlFor="quick-add-status" className={controlStyles.label}>Add to</label>
                <select id="quick-add-status" className={controlStyles.input} value={status} onChange={(e) => setStatus(e.target.value as QuestStatus)}>
                  {DESTINATIONS.map((s) => <option key={s} value={s}>{STATUS_LABELS[s].name} · {STATUS_LABELS[s].plain}</option>)}
                </select>
              </div>
            </div>
            <div className={styles.bottom}>
              {/* Always here, so screen readers announce each Quest as it's added. */}
              <output className={styles.added} aria-live="polite">
                {added && (
                  <>
                    Added to {STATUS_LABELS[added.quest.status].name}:{" "}
                    <Link
                      to={`/s/${added.saga.key}/${added.quest.status === "backlog" ? "backlog" : "board"}?q=${added.quest.id}`}
                      onClick={() => {
                        followedLink.current = true;
                        onClose();
                      }}
                    >
                      {added.quest.key} · {added.quest.title}
                    </Link>
                  </>
                )}
              </output>
              <Dialog.Close asChild><GhostButton>Close</GhostButton></Dialog.Close>
              <Button type="submit" variant="primary" disabled={!saga}>Add</Button>
            </div>
          </form>
        </Frame>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
