import { useEffect, useState } from "react";
import { useExtras, useMe } from "../../shared/api/queries";
import { norseDate } from "../../shared/lib/norseWeekday";
import styles from "./StatusBar.module.css";

/**
 * The bar under the board (design board): the Old Norse day (FR-TODAY-06) and the
 * Saga progress bar (FR-BOARD-08), like an RPG's XP bar.
 */
export function StatusBar({ done, total }: { done: number; total: number }) {
  const me = useMe();
  const extras = useExtras();
  const now = useNow();
  const day = norseDate(now, me.data?.timeZone ?? "UTC");
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  return (
    <footer className={styles.bar}>
      <span className={styles.day}>
        {/* The Norse name is decoration; screen readers get the plain date. */}
        <span className={styles.norse} aria-hidden="true">{day.norse}</span>
        <span aria-hidden="true"> · </span>
        {day.plain}
      </span>

      {extras.progressBar && <div className={styles.progress}>
        <span className={styles.label} id="saga-progress-label">Saga progress</span>
        {/* The real, accessible progress element; the styled bar beside it is just its picture. */}
        <progress
          className={styles.srOnly}
          aria-labelledby="saga-progress-label"
          aria-valuetext={`${done} of ${total} Quests on the board done`}
          value={done}
          max={Math.max(total, 1)}
        />
        <div className={styles.track} aria-hidden="true">
          <span className={styles.cap} />
          <span className={styles.rail}>
            <span className={styles.fill} style={{ width: `${percent}%` }} />
          </span>
          <span className={styles.cap} />
        </div>
        <span className={styles.count} aria-hidden="true">{done} / {total}</span>
      </div>}

      <span className={styles.spacer} />
    </footer>
  );
}

/** The current time, refreshed every minute so the date rolls over at midnight. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
