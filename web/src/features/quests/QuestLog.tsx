import { type KeyboardEvent, useId, useState } from "react";
import { whyRefused } from "../../shared/api/client";
import { useAddNote, useDeleteNote, useEditNote, useMe, useQuestLog } from "../../shared/api/queries";
import type { LogEntry } from "../../shared/api/types";
import { Button, GhostButton } from "../../shared/ui/controls";
import controlStyles from "../../shared/ui/controls.module.css";
import { useNotices } from "../../shared/ui/notices";
import styles from "./QuestLog.module.css";
import { describe } from "./questLogText";
import { useUnsaved } from "./unsaved";

const MAX_NOTE = 2000;

/**
 * The Quest Log (FR-QUEST-13): what happened to this Quest, newest first, with the member's own notes in among it.
 * Notes save on their own, separately from the Quest's Save button.
 */
export function QuestLog({ questId }: { questId: string }) {
  const log = useQuestLog(questId);
  const timeZone = useMe().data?.timeZone ?? "UTC";
  const entries = log.data?.pages.flatMap((page) => page.entries) ?? [];

  const when = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  return (
    <section className={styles.section} aria-labelledby="quest-log-title">
      <div className={styles.header}>
        <h3 id="quest-log-title" className={styles.title}>Quest Log</h3>
        <span className={styles.rule} />
      </div>

      <NoteComposer questId={questId} />

      {log.isPending ? (
        <p className={styles.quiet}>Loading…</p>
      ) : log.isError ? (
        <p className={styles.quiet}>The log couldn't be loaded.</p>
      ) : entries.length === 0 ? (
        <p className={styles.quiet}>Nothing recorded yet. From now on, what happens to this Quest shows up here.</p>
      ) : (
        <ol className={styles.list}>
          {entries.map((entry) => (
            <li key={entry.id} className={`${styles.entry} ${entry.kind === "note" ? styles.noteEntry : ""}`}>
              <time className={styles.when} dateTime={entry.at}>{when.format(new Date(entry.at))}</time>
              {entry.kind === "note" ? <Note questId={questId} note={entry} /> : <span className={styles.what}>{describe(entry)}</span>}
            </li>
          ))}
        </ol>
      )}

      {log.hasNextPage && (
        <GhostButton className={styles.older} onClick={() => void log.fetchNextPage()} disabled={log.isFetchingNextPage}>
          {log.isFetchingNextPage ? "Loading…" : "Show older entries"}
        </GhostButton>
      )}
    </section>
  );
}

/**
 * Ctrl/⌘+Enter saves, Escape cancels. Boxes marked `data-escape-cancels` keep the Quest window open on Escape
 * (QuestDrawer checks for it), so a note being written isn't lost.
 */
function noteKeys(onSave: () => void, onCancel: (box: HTMLTextAreaElement) => void) {
  return (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      onSave();
    } else if (event.key === "Escape") {
      onCancel(event.currentTarget);
    }
  };
}

const errorText = (error: unknown) => whyRefused(error, "body", "Couldn't save the note. Try again.");

function Counter({ length }: { length: number }) {
  return length > MAX_NOTE - 200 ? <span className={styles.counter}>{length.toLocaleString()} / {MAX_NOTE.toLocaleString()}</span> : null;
}

function NoteComposer({ questId }: { questId: string }) {
  const add = useAddNote(questId);
  const [body, setBody] = useState("");
  const id = useId();
  const error = errorText(add.error);
  useUnsaved(body.trim() !== "");

  async function save() {
    if (!body.trim() || add.isPending) return;
    try {
      await add.mutateAsync(body);
      setBody("");
    } catch {
      // Shown under the box; the text stays so nothing is lost.
    }
  }

  return (
    <div className={styles.composer}>
      <label htmlFor={id} className={styles.srOnly}>Add a note</label>
      <textarea
        id={id}
        className={`${controlStyles.input} ${styles.box}`}
        value={body}
        maxLength={MAX_NOTE}
        rows={2}
        placeholder="Add a note: what happened, what you decided…"
        onChange={(e) => setBody(e.target.value)}
        // With a draft, Escape just leaves the box; a second Escape closes the window.
        data-escape-cancels={body.trim() ? "" : undefined}
        onKeyDown={noteKeys(() => void save(), (box) => box.blur())}
        aria-invalid={error ? true : undefined}
      />
      <div className={styles.composerBar}>
        {error ? <span className={controlStyles.error} role="alert">{error}</span> : <span className={styles.hint}>Ctrl/⌘ + Enter to save</span>}
        <Counter length={body.length} />
        <Button onClick={() => void save()} disabled={!body.trim() || add.isPending}>
          {add.isPending ? "Saving…" : "Add note"}
        </Button>
      </div>
    </div>
  );
}

function Note({ questId, note }: { questId: string; note: LogEntry }) {
  const edit = useEditNote(questId);
  const remove = useDeleteNote(questId);
  const { notify } = useNotices();
  const [draft, setDraft] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const id = useId();
  useUnsaved(draft !== null && draft !== note.body);

  function onDeleteFailed() {
    setConfirming(false);
    notify({ tone: "error", title: "Couldn't delete", body: "The note is still here. Try again." });
  }

  async function save() {
    if (draft === null || !draft.trim() || edit.isPending) return;
    try {
      await edit.mutateAsync({ id: note.id, body: draft });
      setDraft(null);
    } catch {
      // Shown under the box.
    }
  }

  if (draft !== null) {
    const error = errorText(edit.error);
    return (
      <div className={styles.noteBody}>
        <label htmlFor={id} className={styles.srOnly}>Edit note</label>
        <textarea
          id={id}
          className={`${controlStyles.input} ${styles.box}`}
          value={draft}
          maxLength={MAX_NOTE}
          rows={3}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- focus follows the click on Edit
          autoFocus
          onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
          data-escape-cancels=""
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={noteKeys(() => void save(), () => setDraft(null))}
        />
        <div className={styles.composerBar}>
          {error && <span className={controlStyles.error} role="alert">{error}</span>}
          <Counter length={draft.length} />
          <GhostButton onClick={() => setDraft(null)}>Cancel</GhostButton>
          <Button onClick={() => void save()} disabled={!draft.trim() || edit.isPending}>
            {edit.isPending ? "Saving…" : "Save note"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.noteBody}>
      <p className={styles.noteText}>
        {note.body}
        {note.editedAt && <span className={styles.edited}> (edited)</span>}
      </p>
      <div className={styles.noteActions}>
        {confirming ? (
          <>
            <span className={styles.hint}>Delete this note?</span>
            <button type="button" className={styles.link} onClick={() => setConfirming(false)}>Keep</button>
            <button
              type="button"
              className={`${styles.link} ${styles.danger}`}
              disabled={remove.isPending}
              onClick={() => remove.mutate(note.id, { onError: onDeleteFailed })}
            >
              Delete
            </button>
          </>
        ) : (
          <>
            <button type="button" className={styles.link} onClick={() => { edit.reset(); setDraft(note.body ?? ""); }}>Edit</button>
            <button type="button" className={styles.link} onClick={() => setConfirming(true)}>Delete</button>
          </>
        )}
      </div>
    </div>
  );
}
