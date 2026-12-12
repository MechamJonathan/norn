import type { CSSProperties } from "react";
import { Link, useLocation } from "react-router";
import { useHero } from "../../shared/api/queries";
import styles from "./HeroBadge.module.css";
import { heroStage } from "./stages";

/** The medallion's ring brightens as the hero rises: iron, frost, gold (King/Queen), then storm-lit at 50. */
function tier(stage: number) {
  if (stage >= 50) return "storm";
  if (stage >= 40) return "gold";
  if (stage >= 20) return "frost";
  return "iron";
}

/**
 * Your hero, always in view at the bottom of the tool bar (FR-HERO-01): a close-up of the face
 * in a round medallion with a level gem, plus the rank, linking to the Hero page. With the bar
 * collapsed, only the medallion shows.
 */
export function HeroBadge({ compact }: { compact: boolean }) {
  const hero = useHero();
  const { pathname } = useLocation();
  if (!hero.data) return null;

  const { level, rank, stage, character } = hero.data;
  const look = heroStage(stage, character);
  const focus = { "--fx": look.face[0], "--fy": look.face[1] } as CSSProperties;

  return (
    <Link
      to="/hero"
      className={`${styles.badge} ${compact ? styles.compact : ""} ${pathname === "/hero" ? styles.here : ""}`}
      title={compact ? `Lv. ${level} · ${rank}` : undefined}
    >
      <span className={styles.medallion} data-tier={tier(stage)} aria-hidden="true">
        <span className={styles.face}>
          <img src={look.image} alt="" style={focus} />
        </span>
        <span className={styles.gem}>{level}</span>
      </span>
      <span className={styles.text}>
        <span className={styles.level}>Lv. {level}</span>{" "}
        <span className={styles.rank}>{rank}</span>
      </span>
    </Link>
  );
}
