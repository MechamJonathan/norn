import hero01 from "./art/hero-01.webp";
import hero05 from "./art/hero-05.webp";
import hero10 from "./art/hero-10.webp";
import hero15 from "./art/hero-15.webp";
import hero20 from "./art/hero-20.webp";
import hero25 from "./art/hero-25.webp";
import hero30 from "./art/hero-30.webp";
import hero35 from "./art/hero-35.webp";
import hero40 from "./art/hero-40.webp";
import hero45 from "./art/hero-45.webp";
import hero50 from "./art/hero-50.webp";

export type HeroStage = { level: number; rank: string; image: string };

/**
 * The hero's 11 looks (FR-HERO-01). The API decides the level and stage; this list mirrors its
 * rank table (HeroLevels.Stages) so the page can show the whole ladder.
 */
export const HERO_STAGES: HeroStage[] = [
  { level: 1, rank: "Novice", image: hero01 },
  { level: 5, rank: "Wanderer", image: hero05 },
  { level: 10, rank: "Explorer", image: hero10 },
  { level: 15, rank: "Warrior", image: hero15 },
  { level: 20, rank: "Veteran", image: hero20 },
  { level: 25, rank: "Champion", image: hero25 },
  { level: 30, rank: "Jarl", image: hero30 },
  { level: 35, rank: "Chieftain", image: hero35 },
  { level: 40, rank: "King", image: hero40 },
  { level: 45, rank: "Legend", image: hero45 },
  { level: 50, rank: "Norse God", image: hero50 },
];

/** The look for a stage level from the API (falls back to the first). */
export function stageImage(stage: number) {
  return (HERO_STAGES.find((s) => s.level === stage) ?? HERO_STAGES[0]).image;
}

/** "142 Quests · 6 Sagas completed", with singulars. */
export function totalsText(quests: number, sagas: number) {
  const q = `${quests} ${quests === 1 ? "Quest" : "Quests"}`;
  const s = `${sagas} ${sagas === 1 ? "Saga" : "Sagas"}`;
  return `${q} · ${s} completed`;
}
