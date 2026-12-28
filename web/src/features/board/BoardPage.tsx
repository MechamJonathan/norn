import { useEffect } from "react";
import { Link, useParams } from "react-router";
import { TopBar } from "../../app/TopBar";
import { useSlideIn } from "../../shared/ui/slideIn";
import { useBoard, useSagas } from "../../shared/api/queries";
import { FilterBar } from "../filters/FilterBar";
import { useFilters } from "../filters/filters";
import { QuestDrawer } from "../quests/QuestDrawer";
import { useOpenQuest } from "../quests/useOpenQuest";
import { rememberSaga } from "../sagas/lastSaga";
import { BoardView } from "./BoardView";
import styles from "./board.module.css";

/** /s/:sagaKey/board: one Saga's board. ?q=<questId> opens that Quest's drawer (bookmarkable, FR-QUEST-02). */
export function BoardPage() {
  const slideIn = useSlideIn();   // slides in from the side of the arrow that led here
  const { sagaKey } = useParams();
  const sagas = useSagas();
  const saga = sagas.data?.find((s) => s.key === sagaKey);
  const board = useBoard(saga?.id);
  const [openQuestId, openQuest] = useOpenQuest();
  const [filters, setFilters] = useFilters();

  useEffect(() => {
    if (saga) rememberSaga(saga.key);
  }, [saga]);

  if (sagas.isPending) return <TopBar />;

  if (!saga) {
    return (
      <>
        <TopBar />
        <p className={styles.message}>
          There's no Saga with the key <strong>{sagaKey}</strong>. <Link to="/sagas">Go to your Sagas</Link>
        </p>
      </>
    );
  }

  return (
    <>
      <TopBar currentSaga={saga} />
      <main className={`${styles.main} ${slideIn}`}>
        <h1 className={styles.srOnly}>{saga.name} board</h1>
        {board.isError && <p className={styles.message}>Couldn't load the board. Refresh to try again.</p>}
        {board.data && (
          <>
            <FilterBar filters={filters} onChange={setFilters} cards={board.data.columns.flatMap((c) => c.quests)} />
            <BoardView board={board.data} sagaId={saga.id} filters={filters} onOpen={openQuest} />
          </>
        )}
      </main>
      <QuestDrawer questId={openQuestId} onClose={() => openQuest(null)} />
    </>
  );
}
