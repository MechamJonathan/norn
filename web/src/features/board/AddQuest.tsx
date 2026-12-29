import { type FormEvent, useState } from "react";
import { ApiError } from "../../shared/api/client";
import { useCreateQuest } from "../../shared/api/queries";
import type { QuestStatus } from "../../shared/api/types";
import controlStyles from "../../shared/ui/controls.module.css";
import { useNotices } from "../../shared/ui/notices";
import { type Filters, matches } from "../filters/filters";
import styles from "./board.module.css";

/** "+ Add Quest": type a title, press Enter. It lands at the top of the column (FR-QUEST-01). */
export function AddQuest({ sagaId, status, filters }: { sagaId: string; status: QuestStatus; filters: Filters }) {
  const { notify } = useNotices();
  const createQuest = useCreateQuest(sagaId);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const submitted = title.trim();
    if (!submitted) return;
    // Clear straight away and keep focus, so the next Quest can be typed immediately.
    setTitle("");
    try {
      const quest = await createQuest.mutateAsync({ title: submitted, status });
      // Otherwise it would seem to vanish: a new Quest has medium priority and no due date.
      if (!matches({ ...quest, dueState: "none" }, filters)) notify({ tone: "info", title: "Added, but hidden", body: `${quest.key} doesn't match your filters.` });
    } catch {
      setTitle((current) => current || submitted);   // put it back so nothing typed is lost
    }
  }

  if (!open) {
    return (
      <button type="button" className={styles.addButton} onClick={() => setOpen(true)}>
        + Add Quest
      </button>
    );
  }

  const error = createQuest.error instanceof ApiError ? createQuest.error.fieldError("title") ?? createQuest.error.message : null;

  return (
    <form className={styles.addForm} onSubmit={onSubmit}>
      <label className={styles.srOnly} htmlFor={`add-${status}`}>New Quest title</label>
      <input
        id={`add-${status}`}
        className={controlStyles.input}
        // Focus moves here because the member just pressed "+ Add Quest" to start typing.
        // oxlint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        placeholder="What needs doing? Enter to add, Esc to close"
        value={title}
        maxLength={200}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            setTitle("");
          }
        }}
      />
      {error && <span className={controlStyles.error}>{error}</span>}
    </form>
  );
}
