import { useCallback, useState } from "react";
import { Link } from "react-router";
import { ApiError } from "../../shared/api/client";
import { useExtras, useMoveFromToday } from "../../shared/api/queries";
import { type QuestStatus, STATUS_LABELS, type Today, type TodayItem } from "../../shared/api/types";
import { useNotices } from "../../shared/ui/notices";
import { RUNES } from "../../shared/ui/runes";
import boardStyles from "../board/board.module.css";
import { MoveMenu } from "../board/MoveMenu";
import { FROM_BOARD } from "../board/moveTargets";
import { CardBody } from "../board/QuestCard";
import { type Completion, QuestComplete } from "../board/QuestComplete";
import styles from "./today.module.css";

/** The three groups, in the order they're shown (FR-TODAY-01). */
const GROUPS = [
  { id: "overdue", name: "Overdue", empty: "Nothing overdue." },
  { id: "dueToday", name: "Due today", empty: "Nothing due today." },
  { id: "inProgress", name: "In progress", empty: "Nothing else in progress." },
] as const;

/** Today with one Quest's status changed. It leaves once it's done, or if being in progress was why it was here. */
function withMove(today: Today, id: string, status: QuestStatus): Today {
  const update = (items: TodayItem[], keep: boolean) =>
    items.flatMap((item) => (item.quest.id !== id ? [item] : keep ? [{ ...item, quest: { ...item.quest, status, inColumnSince: null } }] : []));
  return {
    ...today,
    overdue: update(today.overdue, status !== "urd"),
    dueToday: update(today.dueToday, status !== "urd"),
    inProgress: update(today.inProgress, status === "verdandi"),
  };
}

/** What needs attention today. Open a Quest, or change its status with "Move to…", without leaving (FR-TODAY-03). */
export function TodayView({ today, onOpen }: { today: Today; onOpen: (id: string) => void }) {
  // The server's list, plus a local copy that applies only to the data it was made from (as on the board).
  const [local, setLocal] = useState<{ base: Today; view: Today } | null>(null);
  const view = local && local.base === today ? local.view : today;
  const move = useMoveFromToday();
  const { notify } = useNotices();
  const extras = useExtras();
  const [completion, setCompletion] = useState<Completion | null>(null);
  const clearCompletion = useCallback(() => setCompletion(null), []);

  function moveTo({ quest, saga }: TodayItem, status: QuestStatus) {
    setLocal({ base: today, view: withMove(view, quest.id, status) });
    move.mutate(
      // No neighbours: it goes to the bottom of that column, which this page doesn't show.
      { id: quest.id, version: quest.version, toStatus: status, aboveId: null, belowId: null },
      {
        onSuccess: () => {
          if (status === "urd" && extras.questComplete) setCompletion({ id: Date.now(), questKey: quest.key, title: quest.title });   // FR-BOARD-09
          else notify({ tone: "info", title: `Moved to ${STATUS_LABELS[status].name}`, body: `${quest.key} · ${saga.name}` });
        },
        onError: (error) => {
          setLocal(null);
          notify(
            error instanceof ApiError && error.isConflict
              ? { tone: "warning", title: "Changed somewhere else", body: `${quest.key} now shows its latest version. Try the move again.` }
              : { tone: "error", title: "Couldn't save", body: "Your move was undone so this page matches what's saved." },
          );
        },
      },
    );
  }

  const nothing = GROUPS.every((group) => view[group.id].length === 0);

  return (
    <>
      {nothing ? (
        <div className={styles.nothing}>
          <span className={styles.nothingRune} aria-hidden="true">{RUNES.verdandi}</span>
          <h2 className={styles.nothingTitle}>Nothing needs you today</h2>
          <p className={styles.quiet}>
            Nothing is due or in progress. Rest, or <Link to="/board">pick something from your board</Link>.
          </p>
        </div>
      ) : (
        GROUPS.map((group) => (
          <section key={group.id} className={styles.group} aria-labelledby={`today-${group.id}`}>
            <header className={styles.groupHeader}>
              <h2 id={`today-${group.id}`} className={`${styles.groupName} ${styles[group.id] ?? ""}`}>{group.name}</h2>
              <span className={styles.count}>{view[group.id].length}</span>
              <span className={styles.rule} aria-hidden="true" />
            </header>
            {view[group.id].length === 0 ? (
              <p className={styles.quiet}>{group.empty}</p>
            ) : (
              <ul className={styles.list}>
                {view[group.id].map((item) => (
                  <TodayCard key={item.quest.id} item={item} onOpen={onOpen} onMoveTo={(status) => moveTo(item, status)} />
                ))}
              </ul>
            )}
          </section>
        ))
      )}
      <QuestComplete completion={completion} onDone={clearCompletion} />
    </>
  );
}

function TodayCard({ item: { quest, saga }, onOpen, onMoveTo }: { item: TodayItem; onOpen: (id: string) => void; onMoveTo: (status: QuestStatus) => void }) {
  return (
    // The title is the real button; clicking anywhere else on the card is a shortcut for the mouse.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <li className={`${boardStyles.card} ${styles.card}`} onClick={() => onOpen(quest.id)}>
      <CardBody
        card={quest}
        where={<span className={styles.where}>{saga.name} · {STATUS_LABELS[quest.status].name}</span>}
        title={<button type="button" className={styles.open}>{quest.title}</button>}
        menu={
          <MoveMenu
            card={quest}
            onMoveTo={(_card, status) => onMoveTo(status)}
            destinations={FROM_BOARD.filter((status) => status !== quest.status)}
            bottomOnly
          />
        }
      />
    </li>
  );
}
