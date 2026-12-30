import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { TopBar } from "../../app/TopBar";
import { ApiError } from "../../shared/api/client";
import { useCompleteSaga, useMe, useRenameSaga, useRestoreSaga, useSagaOverview } from "../../shared/api/queries";
import type { SagaOverview } from "../../shared/api/types";
import { formatDay } from "../../shared/lib/moments";
import { Button, GhostButton } from "../../shared/ui/controls";
import controlStyles from "../../shared/ui/controls.module.css";
import { Frame } from "../../shared/ui/Frame";
import { useNotices } from "../../shared/ui/notices";
import { DeleteSagaDialog } from "./DeleteSagaDialog";
import { rememberSaga } from "./lastSaga";
import { NewSagaDialog } from "./NewSagaDialog";
import styles from "./manage.module.css";

/**
 * /sagas: every Saga in one place (FR-SAGA-03–05). Active Sagas can be opened, renamed,
 * marked completed (archived), or deleted; completed ones can be restored or deleted.
 */
export function ManageSagasPage() {
  const overview = useSagaOverview();
  const [newSagaOpen, setNewSagaOpen] = useState(false);
  const [deleting, setDeleting] = useState<SagaOverview | null>(null);
  const { notify } = useNotices();

  const active = overview.data?.filter((s) => s.completedAt === null) ?? [];
  const completed = overview.data?.filter((s) => s.completedAt !== null) ?? [];

  return (
    <>
      <TopBar section="Sagas" />
      <main className={styles.main}>
        <div className={styles.header}>
          <h1 className={styles.title}>Sagas</h1>
          <Button variant="accent" onClick={() => setNewSagaOpen(true)}>+ New Saga</Button>
        </div>

        {overview.isError && <p className={styles.empty}>Couldn't load your Sagas. Refresh to try again.</p>}

        {overview.data && (
          <>
            <SagaSection title="Active" count={active.length} empty="No active Sagas. Create one, or restore a completed one below.">
              {active.map((saga) => (
                <SagaRow key={saga.id} saga={saga} onDelete={() => setDeleting(saga)} />
              ))}
            </SagaSection>

            <SagaSection title="Completed" count={completed.length} empty="Sagas you mark as completed will rest here. You can restore them any time.">
              {completed.map((saga) => (
                <SagaRow key={saga.id} saga={saga} onDelete={() => setDeleting(saga)} />
              ))}
            </SagaSection>
          </>
        )}
      </main>

      <NewSagaDialog
        open={newSagaOpen}
        onOpenChange={setNewSagaOpen}
        onCreated={(saga) => {
          setNewSagaOpen(false);
          notify({ tone: "info", title: "Saga created", body: `${saga.key} · ${saga.name}` });
        }}
      />
      <DeleteSagaDialog
        saga={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(saga) => {
          setDeleting(null);
          notify({ tone: "info", title: "Saga deleted", body: `${saga.name} and its Quests are gone for good.` });
        }}
      />
    </>
  );
}

function SagaSection({ title, count, empty, children }: { title: string; count: number; empty: string; children: React.ReactNode }) {
  const headingId = `sagas-${title.toLowerCase()}`;
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2 id={headingId} className={styles.sectionTitle}>{title}</h2>
        <span className={styles.count}>{count}</span>
        <span className={styles.rule} aria-hidden="true" />
      </div>
      {count === 0 ? <p className={styles.empty}>{empty}</p> : <Frame><ul className={styles.list}>{children}</ul></Frame>}
    </section>
  );
}

function SagaRow({ saga, onDelete }: { saga: SagaOverview; onDelete: () => void }) {
  const complete = useCompleteSaga();
  const restore = useRestoreSaga();
  const rename = useRenameSaga();
  const { notify } = useNotices();
  const timeZone = useMe().data?.timeZone ?? "UTC";
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(saga.name);

  const isCompleted = saga.completedAt !== null;
  const percent = saga.questCount === 0 ? 0 : Math.round((saga.doneCount / saga.questCount) * 100);
  const progressText = `${saga.doneCount} of ${saga.questCount} done`;

  async function onRename(event: FormEvent) {
    event.preventDefault();
    if (name.trim() === saga.name) return setRenaming(false);
    try {
      await rename.mutateAsync({ id: saga.id, name });
      setRenaming(false);
      notify({ tone: "info", title: "Renamed", body: `${saga.key} is now “${name.trim()}”.` });
    } catch {
      // Shown under the field.
    }
  }

  const renameError = rename.error instanceof ApiError ? rename.error.fieldError("name") ?? rename.error.message : null;

  return (
    <li className={`${styles.row} ${isCompleted ? styles.rowCompleted : ""}`}>
      <span className={styles.key}>{saga.key}</span>

      <div className={styles.nameCell}>
        {renaming ? (
          <form onSubmit={onRename} className={styles.renameForm}>
            <label htmlFor={`rename-${saga.id}`} className={styles.srOnly}>New name for {saga.key}</label>
            <input
              id={`rename-${saga.id}`}
              className={controlStyles.input}
              value={name}
              maxLength={80}
              // Focus moves here because the member just chose "Rename".
              // oxlint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              // Select the current name so typing replaces it.
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setName(saga.name);
                  setRenaming(false);
                }
              }}
            />
            {renameError && <span className={controlStyles.error}>{renameError}</span>}
          </form>
        ) : isCompleted ? (
          <span className={styles.name}>{saga.name}</span>
        ) : (
          <Link to={`/s/${saga.key}/board`} className={styles.nameLink} onClick={() => rememberSaga(saga.key)}>
            {saga.name}
          </Link>
        )}
        <span className={styles.meta}>
          {isCompleted ? `Completed ${formatDay(saga.completedAt!, timeZone)} · ${progressText}` : progressText}
        </span>
      </div>

      <div className={styles.progress} aria-hidden="true">
        <span className={styles.progressFill} style={{ width: `${percent}%` }} />
      </div>

      <div className={styles.actions}>
        {isCompleted ? (
          <GhostButton
            disabled={restore.isPending}
            onClick={() =>
              restore.mutate(
                { id: saga.id },
                { onSuccess: () => notify({ tone: "info", title: "Saga restored", body: `${saga.name} is back in your switcher.` }) },
              )
            }
          >
            Restore
          </GhostButton>
        ) : (
          <>
            <GhostButton onClick={() => setRenaming(true)} aria-label={`Rename ${saga.name}`}>Rename</GhostButton>
            <GhostButton
              disabled={complete.isPending}
              onClick={() =>
                complete.mutate(
                  { id: saga.id },
                  { onSuccess: () => notify({ tone: "info", title: "Saga completed", body: `${saga.name} moved to Completed. Restore it any time.` }) },
                )
              }
              aria-label={`Mark as completed: ${saga.name}`}
            >
              Mark as completed
            </GhostButton>
          </>
        )}
        <GhostButton className={styles.delete} onClick={onDelete} aria-label={`Delete ${saga.name}`}>Delete</GhostButton>
      </div>
    </li>
  );
}
