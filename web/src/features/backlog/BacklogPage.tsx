import { useEffect } from "react";
import { Link, useParams } from "react-router";
import { TopBar } from "../../app/TopBar";
import { useSlideIn } from "../../shared/ui/slideIn";
import { useBacklog, useSagas } from "../../shared/api/queries";
import boardStyles from "../board/board.module.css";
import { FilterBar } from "../filters/FilterBar";
import { useFilters } from "../filters/filters";
import { QuestDrawer } from "../quests/QuestDrawer";
import { useOpenQuest } from "../quests/useOpenQuest";
import { rememberSaga } from "../sagas/lastSaga";
import { BacklogView } from "./BacklogView";
import styles from "./backlog.module.css";

/** /s/:sagaKey/backlog: one Saga's backlog (FR-BACKLOG-01). ?q=<questId> opens that Quest, as on the board. */
export function BacklogPage() {
  const slideIn = useSlideIn();   // slides in from the side of the arrow that led here
  const { sagaKey } = useParams();
  const sagas = useSagas();
  const saga = sagas.data?.find((s) => s.key === sagaKey);
  const backlog = useBacklog(saga?.id);
  const [openQuestId, openQuest] = useOpenQuest();
  const [filters, setFilters] = useFilters();

  useEffect(() => {
    if (saga) rememberSaga(saga.key);
  }, [saga]);

  if (sagas.isPending) return <TopBar section="Backlog" />;

  if (!saga) {
    return (
      <>
        <TopBar section="Backlog" />
        <p className={boardStyles.message}>
          There's no Saga with the key <strong>{sagaKey}</strong>. <Link to="/sagas">Go to your Sagas</Link>
        </p>
      </>
    );
  }

  return (
    <>
      <TopBar currentSaga={saga} section="Backlog" />
      <main className={`${boardStyles.main} ${slideIn}`}>
        <h1 className={boardStyles.srOnly}>{saga.name} backlog</h1>
        {backlog.isError && <p className={boardStyles.message}>Couldn't load the backlog. Refresh to try again.</p>}
        {backlog.data && (
          <div className={styles.list}>
            <FilterBar filters={filters} onChange={setFilters} cards={backlog.data.quests} />
            <BacklogView backlog={backlog.data} sagaId={saga.id} filters={filters} onOpen={openQuest} />
          </div>
        )}
      </main>
      <QuestDrawer questId={openQuestId} onClose={() => openQuest(null)} />
    </>
  );
}
