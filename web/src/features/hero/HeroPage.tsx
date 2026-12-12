import { TopBar } from "../../app/TopBar";
import { useHero } from "../../shared/api/queries";
import type { Hero } from "../../shared/api/types";
import { Frame } from "../../shared/ui/Frame";
import styles from "./hero.module.css";
import { HERO_STAGES, stageImage, totalsText } from "./stages";

/** The Hero tool (FR-HERO-01): your character, level, totals, and the ranks still ahead. */
export function HeroPage() {
  const hero = useHero();

  return (
    <>
      <TopBar section="Hero" />
      <main className={styles.main}>
        {hero.isError && <p className={styles.empty}>Couldn't load your hero. Refresh to try again.</p>}
        {hero.data && <HeroSheet hero={hero.data} />}
      </main>
    </>
  );
}

function HeroSheet({ hero }: { hero: Hero }) {
  const { level, rank, xp, levelXp, nextLevelXp } = hero;
  const atMax = nextLevelXp === null;
  const into = xp - levelXp;
  const span = atMax ? 1 : nextLevelXp - levelXp;
  const percent = atMax ? 100 : Math.round((into / span) * 100);

  return (
    <>
      <section className={styles.sheet} aria-labelledby="hero-title">
        <Frame className={styles.portraitFrame} fill="#000">
          <img
            className={styles.portrait}
            src={stageImage(hero.stage)}
            alt={`Level ${level} hero, ${rank}`}
            width={320}
            height={320}
          />
        </Frame>

        <div className={styles.details}>
          <p className={styles.level}>Lv. {level}</p>
          <h1 className={styles.rank} id="hero-title">{rank}</h1>
          <p className={styles.totals}>{totalsText(hero.questsCompleted, hero.sagasCompleted)}</p>

          <div className={styles.xp}>
            <span className={styles.xpLabel} id="hero-xp-label">{atMax ? "Max level" : `Progress to Lv. ${level + 1}`}</span>
            {/* The real, accessible progress element; the styled bar beside it is its picture. */}
            <progress
              className={styles.srOnly}
              aria-labelledby="hero-xp-label"
              aria-valuetext={atMax ? `Level ${level}, the highest level` : `${into} of ${span} XP to level ${level + 1}`}
              value={atMax ? 1 : into}
              max={span}
            />
            <div className={styles.track} aria-hidden="true">
              <span className={styles.cap} />
              <span className={styles.rail}>
                <span className={styles.fill} style={{ width: `${percent}%` }} />
              </span>
              <span className={styles.cap} />
            </div>
            <span className={styles.xpCount} aria-hidden="true">
              {atMax ? `${xp} XP` : `${into} / ${span} XP`}
            </span>
          </div>

          <p className={styles.hint}>A finished Quest earns 10 XP; a completed Saga earns 50.</p>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="ranks-title">
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle} id="ranks-title">Ranks</h2>
          <span className={styles.rule} />
        </div>
        <ol className={styles.ranks}>
          {HERO_STAGES.map((stage) => {
            const reached = level >= stage.level;
            const current = stage.level === hero.stage;
            return (
              <li
                key={stage.level}
                className={`${styles.stage} ${reached ? "" : styles.locked} ${current ? styles.current : ""}`}
                aria-current={current ? "step" : undefined}
              >
                <img className={styles.stageImage} src={stage.image} alt="" width={84} height={84} />
                <span className={styles.stageLevel}>Lv. {stage.level}</span>
                <span className={styles.stageRank}>{stage.rank}</span>
                <span className={styles.srOnly}>{reached ? "reached" : "locked"}</span>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
