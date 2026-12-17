import { useEffect } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { TopBar } from "../../app/TopBar";
import { useSlideIn } from "../../shared/ui/slideIn";
import { useBacklog, useSagas } from "../../shared/api/queries";
import boardStyles from "../board/board.module.css";
import { QuestDrawer } from "../quests/QuestDrawer";
import { rememberSaga } from "../sagas/lastSaga";
import { BacklogView } from "./BacklogView";

/** /s/:sagaKey/backlog: one Saga's backlog (FR-BACKLOG-01). ?q=<questId> opens that Quest, as on the board. */
export function BacklogPage() {
  const slideIn = useSlideIn();   // slides in from the side of the arrow that led here
  const { sagaKey } = useParams();
  const sagas = useSagas();
  const saga = sagas.data?.find((s) => s.key === sagaKey);
  const backlog = useBacklog(saga?.id);
  const [params, setParams] = useSearchParams();
  const openQuestId = params.get("q");

  useEffect(() => {
    if (saga) rememberSaga(saga.key);
  }, [saga]);

  if (sagas.isPending) return <TopBar section="Backlog" />;

  if (!saga) {
    return (
      <>
        <TopBar section="Backlog" />
        <p className={boardStyles.message}>
          There's no Saga with the key <strong>{sagaKey}</strong>. <Link to="/">Go to your Sagas</Link>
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
        {backlog.data && <BacklogView backlog={backlog.data} sagaId={saga.id} onOpen={(id) => setParams({ q: id })} />}
      </main>
      <QuestDrawer questId={openQuestId} sagaId={saga.id} onClose={() => setParams({})} />
    </>
  );
}
