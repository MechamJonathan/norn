import * as Dialog from "@radix-ui/react-dialog";
import { type FormEvent, useState } from "react";
import { ApiError } from "../../shared/api/client";
import { type QuestPatch, useDeleteQuest, useQuest, useUpdateQuest } from "../../shared/api/queries";
import { PRIORITIES, type Quest, type QuestPriority, STATUS_LABELS } from "../../shared/api/types";
import { Button, GhostButton, TextField } from "../../shared/ui/controls";
import controlStyles from "../../shared/ui/controls.module.css";
import { useNotices } from "../../shared/ui/notices";
import { Rune } from "../../shared/ui/Rune";
import { RUNES } from "../../shared/ui/runes";
import styles from "./QuestDrawer.module.css";
import { QuestLog } from "./QuestLog";
import { TaskList } from "./TaskList";

/** View and edit one Quest in a window centered over the page (FR-QUEST-02, 04, 05, 06, 09, 13). */
export function QuestDrawer({ questId, onClose }: { questId: string | null; onClose: () => void }) {
  const quest = useQuest(questId);

  return (
    <Dialog.Root open={questId !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={styles.drawer}
          aria-describedby={undefined}
          // Escape in a note being written cancels that note instead of closing the window (QuestLog).
          onEscapeKeyDown={(event) => {
            if (document.activeElement instanceof HTMLElement && document.activeElement.dataset.escapeCancels !== undefined) event.preventDefault();
          }}
        >
          <div className={styles.panel}>
            {quest.data ? (
              // Re-mount the form when a different Quest (or a newer version) loads.
              <>
                <QuestForm key={`${quest.data.id}:${quest.data.updatedAt}`} quest={quest.data} onClose={onClose} />
                {/* Outside the form, so saving the Quest doesn't wipe a note being written. */}
                <QuestLog key={quest.data.id} questId={quest.data.id} />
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
    </Dialog.Root>
  );
}

/** Shown when an edit or delete was based on an older version of the Quest (412, NFR-DATA-01). */
const CHANGED_ELSEWHERE = (key: string) => ({
  tone: "warning" as const,
  title: "Changed somewhere else",
  body: `${key} was changed in another tab or device. It now shows the latest version; make your change again.`,
});

function QuestForm({ quest, onClose }: { quest: Quest; onClose: () => void }) {
  const update = useUpdateQuest(quest.sagaId);
  const remove = useDeleteQuest(quest.sagaId);
  const { notify } = useNotices();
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
  const status = STATUS_LABELS[quest.status];
  const dirty =
    title !== quest.title || description !== (quest.description ?? "") || priority !== quest.priority || dueDate !== (quest.dueDate ?? "");

  async function onSave(event: FormEvent) {
    event.preventDefault();
    const patch: QuestPatch = {};
    if (title !== quest.title) patch.title = title;
    if (description !== (quest.description ?? "")) patch.description = description || null;
    if (priority !== quest.priority) patch.priority = priority;
    if (dueDate !== (quest.dueDate ?? "")) patch.dueDate = dueDate || null;
    try {
      await update.mutateAsync({ id: quest.id, version: quest.version, patch });
      notify({ tone: "info", title: "Saved", body: `${quest.key} is up to date.` });
    } catch (error) {
      // Field errors are shown in the form. A conflict reloads the form with the latest version (NFR-DATA-01).
      if (error instanceof ApiError && error.isConflict) notify(CHANGED_ELSEWHERE(quest.key));
    }
  }

  async function onDelete() {
    try {
      await remove.mutateAsync({ id: quest.id, version: quest.version });
    } catch (error) {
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
          {quest.status !== "backlog" && <Rune glyph={RUNES[quest.status]} color="var(--color-frost)" />}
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
          <select id="quest-priority" className={controlStyles.input} value={priority} onChange={(e) => setPriority(e.target.value as QuestPriority)}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>{p[0]!.toUpperCase() + p.slice(1)}</option>
            ))}
          </select>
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

      <p className={styles.meta}>
        Created {new Date(quest.createdAt).toLocaleDateString()} · Updated {new Date(quest.updatedAt).toLocaleString()}
      </p>
    </form>
  );
}
