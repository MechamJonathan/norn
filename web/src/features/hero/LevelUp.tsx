import { useEffect, useRef, useState } from "react";
import { useHero } from "../../shared/api/queries";
import type { HeroCharacter } from "../../shared/api/types";
import styles from "./LevelUp.module.css";
import { stageImage } from "./stages";

type Moment = { id: number; level: number; rank: string; stage: number; newRank: boolean; character: HeroCharacter };

/**
 * The "Level up" moment (FR-HERO-01). Watches the hero and, when the level goes up, shows a
 * notice for about 4 seconds (with the new look when a new rank is reached). Mounted once in the
 * app shell so it works from any tool. Like "Quest complete", it's a polite live region and its
 * animation switches off for reduced motion (NFR-A11Y-04).
 */
export function LevelUp() {
  const hero = useHero();
  const seen = useRef<{ level: number; stage: number } | null>(null);
  const [moment, setMoment] = useState<Moment | null>(null);

  const level = hero.data?.level;
  const stage = hero.data?.stage;
  const rank = hero.data?.rank;
  const character = hero.data?.character ?? "male";

  useEffect(() => {
    if (level === undefined || stage === undefined || rank === undefined) return;
    const before = seen.current;
    seen.current = { level, stage };
    // The first value is just where we start; only a rise afterwards is a level up.
    if (before && level > before.level) {
      setMoment({ id: Date.now(), level, rank, stage, newRank: stage > before.stage, character });
    }
  }, [level, stage, rank, character]);

  useEffect(() => {
    if (!moment) return;
    const timer = setTimeout(() => setMoment(null), 4200);
    return () => clearTimeout(timer);
  }, [moment]);

  return (
    <output className={styles.region} aria-live="polite">
      {moment && (
        <div key={moment.id} className={styles.banner}>
          <img className={styles.portrait} src={stageImage(moment.stage, moment.character)} alt="" width={72} height={72} />
          <div className={styles.text}>
            <span className={styles.title}>Level up!</span>
            <span className={styles.detail}>
              {moment.newRank ? `New rank: ${moment.rank} · Lv. ${moment.level}` : `Lv. ${moment.level} · ${moment.rank}`}
            </span>
          </div>
        </div>
      )}
    </output>
  );
}
