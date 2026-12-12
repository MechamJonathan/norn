import { Link, useLocation } from "react-router";
import { useHero } from "../../shared/api/queries";
import styles from "./HeroBadge.module.css";
import { stageImage } from "./stages";

/**
 * Your hero, always in view at the bottom of the tool bar (FR-HERO-01): portrait, level and
 * rank, linking to the Hero page. With the bar collapsed, only the portrait shows.
 */
export function HeroBadge({ compact }: { compact: boolean }) {
  const hero = useHero();
  const { pathname } = useLocation();
  if (!hero.data) return null;

  const { level, rank, stage, character } = hero.data;
  const here = pathname === "/hero";

  return (
    <Link
      to="/hero"
      className={`${styles.badge} ${compact ? styles.compact : ""} ${here ? styles.here : ""}`}
      title={compact ? `Lv. ${level} · ${rank}` : undefined}
    >
      <span className={styles.portrait}>
        <img src={stageImage(stage, character)} alt="" width={72} height={72} />
      </span>
      <span className={styles.text}>
        <span className={styles.level}>Lv. {level}</span>{" "}
        <span className={styles.rank}>{rank}</span>
      </span>
    </Link>
  );
}
