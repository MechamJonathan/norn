import { useSearchParams } from "react-router";
import { TopBar } from "../../app/TopBar";
import { useToday } from "../../shared/api/queries";
import { norseDate } from "../../shared/lib/norseWeekday";
import { QuestDrawer } from "../quests/QuestDrawer";
import { TodayView } from "./TodayView";
import styles from "./today.module.css";

/** /today: what needs attention today, across every active Saga (FR-TODAY-01). ?q=<questId> opens that Quest. */
export function TodayPage() {
  const today = useToday();
  const [params, setParams] = useSearchParams();
  // The server's date for this member. It has no time zone of its own, so it's read as UTC.
  const day = today.data && norseDate(new Date(`${today.data.today}T00:00:00Z`), "UTC");

  return (
    <>
      <TopBar section="Today" />
      <main className={styles.main}>
        <header className={styles.header}>
          <h1 className={styles.title}>Today</h1>
          {day && (
            <span className={styles.day}>
              {/* The Norse name is decoration; screen readers get the plain date. */}
              <span className={styles.norse} aria-hidden="true">{day.norse}</span>
              <span aria-hidden="true"> · </span>
              {day.plain}
            </span>
          )}
        </header>
        {today.isError && !today.data && <p className={styles.quiet}>Couldn't load today. Refresh to try again.</p>}
        {today.data && <TodayView today={today.data} onOpen={(id) => setParams({ q: id })} />}
      </main>
      <QuestDrawer questId={params.get("q")} onClose={() => setParams({})} />
    </>
  );
}
