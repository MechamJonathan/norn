import * as Dialog from "@radix-ui/react-dialog";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../shared/api/client";
import { type QuestPatch, useDeleteQuest, useMe, useQuest, useUpdateQuest } from "../../shared/api/queries";
import { PRIORITIES, type Quest, type QuestPriority, STATUS_LABELS } from "../../shared/api/types";
import { Button, GhostButton, Select, TextField } from "../../shared/ui/controls";
import { formatDay, formatMoment } from "../../shared/lib/moments";
import controlStyles from "../../shared/ui/controls.module.css";
import { useNotices } from "../../shared/ui/notices";
import { useReturnFocus } from "../../shared/ui/returnFocus";
import { Rune } from "../../shared/ui/Rune";
import { RUNES } from "../../shared/ui/runes";
import { DiscardDialog } from "./DiscardDialog";
import styles from "./QuestDrawer.module.css";
import { QuestLog } from "./QuestLog";
import { TaskList } from "./TaskList";
import { type ReportUnsaved, UnsavedContext, useUnsaved } from "./unsaved";

/** View and edit one Quest in a window centered over the page (FR-QUEST-02, 04, 05, 06, 09, 13). */
export function QuestDrawer({ questId, onClose }: { questId: string | null; onClose: () => void }) {
  const unsaved = useRef(new Set<string>());
  const [asking, setAsking] = useState(false);

  const report = useCallback<ReportUnsaved>((part, isUnsaved) => {
    if (isUnsaved) unsaved.current.add(part);
    else unsaved.current.delete(part);
    if (unsaved.current.size === 0) setAsking(false);   // a save finished while it was asking: nothing left to lose
  }, []);

  // Reloading or closing the tab asks too. The browser words that question itself.
  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (unsaved.current.size > 0) event.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, []);

  /** Escape, a click outside, or the Close button. */
  function onCloseRequest() {
    if (unsaved.current.size > 0) setAsking(true);
    else onClose();
  }

  return (
    <UnsavedContext value={report}>
      <Dialog.Root open={questId !== null} onOpenChange={(open) => !open && onCloseRequest()}>
        {questId !== null && <QuestWindow questId={questId} onClose={onClose} />}
      </Dialog.Root>
      <DiscardDialog open={asking} onKeep={() => setAsking(false)} onDiscard={onClose} />
    </UnsavedContext>
  );
}

function QuestWindow({ questId, onClose }: { questId: string; onClose: () => void }) {
  const quest = useQuest(questId);
  const returnFocus = useReturnFocus();   // to the card it was opened from

  return (
    <Dialog.Portal>
      <Dialog.Overlay className={styles.overlay} />
      <Dialog.Content
        className={styles.drawer}
        aria-describedby={undefined}
        onCloseAutoFocus={returnFocus}
        // Escape in a note being written cancels that note instead of closing the window (QuestLog).
        onEscapeKeyDown={(event) => {
          if (document.activeElement instanceof HTMLElement && document.activeElement.dataset.escapeCancels !== undefined) event.preventDefault();
        }}
      >
        <div className={styles.panel}>
          {quest.data ? (
            <>
              <QuestForm key={quest.data.id} latest={quest.data} onClose={onClose} />
              {/* Outside the form, so saving the Quest doesn't wipe a note being written. */}
              <QuestLog key={`log-${quest.data.id}`} questId={quest.data.id} />
            </>
          ) : (
            <div className={styles.loading}>
              <Dialog.Title className={styles.srOnly}>Quest</Dialog.Title>
              {quest.isError ? "This Quest couldn't be found." : "Loading…"}
            </div>
          )}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

/** Shown when an edit or delete was based on an older version of the Quest (412, NFR-DATA-01). */
const CHANGED_ELSEWHERE = (key: string) => ({
  tone: "warning" as const,
  title: "Changed somewhere else",
  body: `${key} was changed in another tab or device. It now shows the latest version; make your change again.`,
});

/** Why a save failed, when it isn't about one field (those say so themselves) or a conflict (which has its own notice). */
function saveFailure(error: unknown): string | undefined {
  if (!error) return undefined;
  if (error instanceof ApiError) {
    if (error.isConflict || SHOWN_FIELDS.some((field) => error.fieldError(field))) return undefined;
    if (error.status === 404) return "This Quest was deleted somewhere else, so it can't be saved.";
  }
  return "Couldn't save. Your changes are still here, so you can try again.";
}
const SHOWN_FIELDS = ["title", "dueDate", "description"];

function QuestForm({ latest, onClose }: { latest: Quest; onClose: () => void }) {
  const update = useUpdateQuest(latest.sagaId);
  const remove = useDeleteQuest(latest.sagaId);
  /** The Quest the fields were filled in from. Edits are compared with it, and based on its version. */
  const [quest, setQuest] = useState(latest);
  const { notify } = useNotices();
  const timeZone = useMe().data?.timeZone ?? "UTC";
  const [title, setTitle] = useState(quest.title);
  const [description, setDescription] = useState(quest.description ?? "");
  const [priority, setPriority] = useState<QuestPriority>(quest.priority);
  const [dueDate, setDueDate] = useState(quest.dueDate ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editingDescription, setEditingDescription] = useState(false);
  // Once edited, the description keeps the text box's height. If it shrank, whatever is below would slide away
  // from under the pointer, and the click that left the box (on Save, say) would miss.
  const [descriptionHeight, setDescriptionHeight] = useState<number>();

  const apiError = update.error instanceof ApiError ? update.error : null;
  const status = STATUS_LABELS[latest.status];
  const dirty =
    title !== quest.title || description !== (quest.description ?? "") || priority !== quest.priority || dueDate !== (quest.dueDate ?? "");

  useUnsaved(dirty);

  function show(next: Quest) {
    setQuest(next);
    setTitle(next.title);
    setDescription(next.description ?? "");
    setPriority(next.priority);
    setDueDate(next.dueDate ?? "");
  }

  // Changed in another tab: show that, unless it would wipe an edit being made here. Saving that edit is then refused
  // as out of date, with a notice, instead of it vanishing on its own (NFR-DATA-01).
  const editedElsewhere = latest.updatedAt !== quest.updatedAt;
  if (editedElsewhere && !dirty) show(latest);
  const version = editedElsewhere ? quest.version : latest.version;   // the same content can have a newer version, after a move
  const failure = saveFailure(update.error);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    const patch: QuestPatch = {};
    if (title !== quest.title) patch.title = title;
    if (description !== (quest.description ?? "")) patch.description = description || null;
    if (priority !== quest.priority) patch.priority = priority;
    if (dueDate !== (quest.dueDate ?? "")) patch.dueDate = dueDate || null;
    try {
      show(await update.mutateAsync({ id: quest.id, version, patch }));
      notify({ tone: "info", title: "Saved", body: `${quest.key} is up to date.` });
    } catch (error) {
      // Other errors are shown in the form. A conflict reloads the form with the latest version (NFR-DATA-01).
      if (error instanceof ApiError && error.isConflict) {
        show(quest);   // drops the edit, so the latest version takes its place
        notify(CHANGED_ELSEWHERE(quest.key));
      }
    }
  }

  async function onDelete() {
    try {
      await remove.mutateAsync({ id: quest.id, version });
    } catch (error) {
      if (error instanceof ApiError && error.isConflict) show(quest);
      notify(error instanceof ApiError && error.isConflict
        ? CHANGED_ELSEWHERE(quest.key)
        : { tone: "error", title: "Couldn't delete", body: "Nothing was deleted. Try again." });
      setConfirmDelete(false);
      return;
    }
    notify({ tone: "info", title: "Deleted", body: `${quest.key} is gone for good.` });
    onClose();
  }

  return (
    <form className={styles.form} onSubmit={onSave}>
      <div className={styles.top}>
        <span className={styles.key}>{quest.key}</span>
        <span className={styles.status}>
          {latest.status !== "backlog" && <Rune glyph={RUNES[latest.status]} color="var(--color-frost)" />}
          {status.name} · {status.plain}
        </span>
        <Dialog.Close asChild>
          <button type="button" className={styles.close} aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M2 2l12 12M14 2L2 14" />
            </svg>
          </button>
        </Dialog.Close>
      </div>

      <Dialog.Title className={styles.srOnly}>{quest.key}: {quest.title}</Dialog.Title>

      <TextField label="Title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} error={apiError?.fieldError("title")} />

      <div className={styles.row}>
        <div className={controlStyles.field}>
          <label htmlFor="quest-priority" className={controlStyles.label}>Priority</label>
          <Select id="quest-priority" value={priority} onChange={(e) => setPriority(e.target.value as QuestPriority)}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>{p[0]!.toUpperCase() + p.slice(1)}</option>
            ))}
          </Select>
        </div>
        <TextField label="Due date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} error={apiError?.fieldError("dueDate")} />
      </div>

      <div className={controlStyles.field}>
        <label htmlFor="quest-description" className={controlStyles.label}>Description</label>
        {/* Reads as plain text until clicked; then it's a normal text box. Edits still need Save. */}
        {editingDescription || apiError?.fieldError("description") ? (
          <textarea
            id="quest-description"
            className={controlStyles.input}
            value={description}
            maxLength={10000}
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- focus follows the user's click on the description
            autoFocus
            onChange={(e) => setDescription(e.target.value)}
            onBlur={(e) => {
              setDescriptionHeight(e.currentTarget.offsetHeight);
              setEditingDescription(false);
            }}
            placeholder="Details, links, anything that helps."
          />
        ) : (
          <button
            type="button"
            id="quest-description"
            className={`${styles.description} ${description ? "" : styles.descriptionEmpty}`}
            style={{ minHeight: descriptionHeight }}
            onClick={() => setEditingDescription(true)}
            title="Click to edit"
          >
            {description || "Add details, links, anything that helps…"}
          </button>
        )}
        {apiError?.fieldError("description") && <span className={controlStyles.error}>{apiError.fieldError("description")}</span>}
      </div>

      {/* Tasks save as you go; the Save button below is only for the fields above. */}
      <TaskList questId={quest.id} sagaId={quest.sagaId} />

      <div className={styles.actions}>
        <Button type="submit" variant="primary" disabled={!dirty || update.isPending}>
          {update.isPending ? "Saving…" : "Save"}
        </Button>
        <span className={styles.spacer} />
        {confirmDelete ? (
          <>
            <GhostButton onClick={() => setConfirmDelete(false)}>Keep it</GhostButton>
            <Button variant="danger" onClick={onDelete} disabled={remove.isPending}>Delete forever</Button>
          </>
        ) : (
          <GhostButton className={styles.deleteButton} onClick={() => setConfirmDelete(true)}>Delete</GhostButton>
        )}
      </div>

      {failure && <p className={styles.saveError} role="alert">{failure}</p>}

      <p className={styles.meta}>
        Created {formatDay(quest.createdAt, timeZone)} · Updated {formatMoment(quest.updatedAt, timeZone)}
      </p>
    </form>
  );
}
