import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { type KeyboardEvent, useRef, useState } from "react";
import { ApiError } from "../../shared/api/client";
import { useAddTask, useDeleteTask, useMoveTask, useTasks, useUpdateTask } from "../../shared/api/queries";
import type { QuestTask } from "../../shared/api/types";
import styles from "./TaskList.module.css";

const MAX_TASKS = 50;

/**
 * A Quest's checklist (FR-QUEST-06): add, rename, check, reorder (drag the grip, or focus it and
 * use Space + arrow keys), and delete. Every change saves at once. Checking every Task leaves the
 * Quest where it is: moving it to Urd is always your call.
 */
export function TaskList({ questId, sagaId }: { questId: string; sagaId: string }) {
  const tasks = useTasks(questId);
  const move = useMoveTask(questId, sagaId);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const list = tasks.data ?? [];
  const done = list.filter((t) => t.isDone).length;

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = list.findIndex((t) => t.id === active.id);
    const to = list.findIndex((t) => t.id === over.id);
    const order = arrayMove(list, from, to);
    move.mutate({
      id: String(active.id),
      aboveId: order[to - 1]?.id ?? null,
      belowId: order[to + 1]?.id ?? null,
      order,
    });
  }

  return (
    <section className={styles.section} aria-labelledby={`tasks-${questId}`}>
      <div className={styles.header}>
        <h3 className={styles.title} id={`tasks-${questId}`}>Tasks</h3>
        {list.length > 0 && (
          <span className={styles.count} aria-label={`${done} of ${list.length} done`}>
            {done} / {list.length}
          </span>
        )}
        <span className={styles.rule} />
      </div>

      {tasks.isError && <p className={styles.empty}>Couldn't load the Tasks.</p>}

      {list.length > 0 && (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={list.map((t) => t.id)} strategy={verticalListSortingStrategy}>
            <ul className={styles.list}>
              {list.map((task) => (
                <TaskRow key={task.id} task={task} questId={questId} sagaId={sagaId} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      {tasks.isSuccess && <AddTask questId={questId} sagaId={sagaId} full={list.length >= MAX_TASKS} />}
    </section>
  );
}

function TaskRow({ task, questId, sagaId }: { task: QuestTask; questId: string; sagaId: string }) {
  const update = useUpdateTask(questId, sagaId);
  const remove = useDeleteTask(questId, sagaId);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(task.title);

  function save() {
    const title = draft.trim();
    setEditing(false);
    if (!title || title === task.title) {
      setDraft(task.title);
      return;
    }
    update.mutate({ id: task.id, title });
  }

  function onEditKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      save();
    } else if (event.key === "Escape") {
      // Cancel the rename without closing the drawer.
      event.preventDefault();
      event.stopPropagation();
      setDraft(task.title);
      setEditing(false);
    }
  }

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`${styles.row} ${task.isDone ? styles.done : ""} ${isDragging ? styles.dragging : ""}`}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        className={styles.grip}
        aria-label={`Reorder ${task.title}`}
        {...attributes}
        {...listeners}
      >
        <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden="true">
          <circle cx="2.5" cy="2.5" r="1.3" /><circle cx="7.5" cy="2.5" r="1.3" />
          <circle cx="2.5" cy="7" r="1.3" /><circle cx="7.5" cy="7" r="1.3" />
          <circle cx="2.5" cy="11.5" r="1.3" /><circle cx="7.5" cy="11.5" r="1.3" />
        </svg>
      </button>

      <input
        type="checkbox"
        className={styles.check}
        checked={task.isDone}
        onChange={(e) => update.mutate({ id: task.id, isDone: e.target.checked })}
        aria-label={task.title}
      />

      {editing ? (
        <input
          className={styles.edit}
          value={draft}
          maxLength={200}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- focus follows the user's click on the title
          autoFocus
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={onEditKey}
          aria-label={`Rename ${task.title}`}
        />
      ) : (
        <button type="button" className={styles.text} onClick={() => setEditing(true)} title="Click to rename">
          {task.title}
        </button>
      )}

      <button type="button" className={styles.remove} aria-label={`Delete ${task.title}`} onClick={() => remove.mutate(task.id)}>
        <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M2 2l12 12M14 2L2 14" />
        </svg>
      </button>
    </li>
  );
}

function AddTask({ questId, sagaId, full }: { questId: string; sagaId: string; full: boolean }) {
  const add = useAddTask(questId, sagaId);
  const [title, setTitle] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const error = add.error instanceof ApiError ? add.error.fieldError("title") ?? add.error.message : null;

  // The list sits inside the Quest's form, so Enter here must not submit (save) the whole Quest.
  async function onSubmit(event: { preventDefault(): void; stopPropagation(): void }) {
    event.preventDefault();
    event.stopPropagation();
    const trimmed = title.trim();
    if (!trimmed) return;
    try {
      await add.mutateAsync(trimmed);
      setTitle("");
    } catch {
      // Shown below the field.
    }
    input.current?.focus();
  }

  if (full) return <p className={styles.empty}>This Quest has {MAX_TASKS} Tasks, the most allowed.</p>;

  return (
    // Not a <form>: forms can't nest, and this lives inside the Quest's form.
    <div className={styles.add}>
      <input
        ref={input}
        className={styles.addInput}
        value={title}
        maxLength={200}
        placeholder="Add a Task…"
        aria-label="Add a Task"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void onSubmit(e);
        }}
      />
      <button type="button" className={styles.addButton} onClick={onSubmit} disabled={!title.trim() || add.isPending}>
        Add
      </button>
      {error && <span className={styles.error}>{error}</span>}
    </div>
  );
}
