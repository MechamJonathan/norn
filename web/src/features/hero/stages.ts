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
import heroine01 from "./art/heroine-01.webp";
import heroine05 from "./art/heroine-05.webp";
import heroine10 from "./art/heroine-10.webp";
import heroine15 from "./art/heroine-15.webp";
import heroine20 from "./art/heroine-20.webp";
import heroine25 from "./art/heroine-25.webp";
import heroine30 from "./art/heroine-30.webp";
import heroine35 from "./art/heroine-35.webp";
import heroine40 from "./art/heroine-40.webp";
import heroine45 from "./art/heroine-45.webp";
import heroine50 from "./art/heroine-50.webp";
import type { HeroCharacter } from "../../shared/api/types";

/** `face` is where the face sits in the art, as fractions of its width and height (for close-ups). */
export type HeroStage = { level: number; rank: string; image: string; face: [number, number] };

const MALE: HeroStage[] = [
  { level: 1, rank: "Peasant", image: hero01, face: [0.57, 0.37] },
  { level: 5, rank: "Wanderer", image: hero05, face: [0.58, 0.37] },
  { level: 10, rank: "Explorer", image: hero10, face: [0.54, 0.39] },
  { level: 15, rank: "Warrior", image: hero15, face: [0.53, 0.36] },
  { level: 20, rank: "Berserker", image: hero20, face: [0.50, 0.32] },
  { level: 25, rank: "Champion", image: hero25, face: [0.49, 0.28] },
  { level: 30, rank: "Jarl", image: hero30, face: [0.48, 0.28] },
  { level: 35, rank: "Chieftain", image: hero35, face: [0.47, 0.28] },
  { level: 40, rank: "King", image: hero40, face: [0.59, 0.18] },
  { level: 45, rank: "Legend", image: hero45, face: [0.54, 0.17] },
  { level: 50, rank: "Norse God", image: hero50, face: [0.56, 0.14] },
];

const FEMALE: HeroStage[] = [
  { level: 1, rank: "Peasant", image: heroine01, face: [0.52, 0.28] },
  { level: 5, rank: "Wanderer", image: heroine05, face: [0.55, 0.26] },
  { level: 10, rank: "Explorer", image: heroine10, face: [0.52, 0.26] },
  { level: 15, rank: "Warrior", image: heroine15, face: [0.55, 0.29] },
  { level: 20, rank: "Berserker", image: heroine20, face: [0.50, 0.25] },
  { level: 25, rank: "Champion", image: heroine25, face: [0.53, 0.14] },
  { level: 30, rank: "Jarl", image: heroine30, face: [0.52, 0.14] },
  { level: 35, rank: "Chieftain", image: heroine35, face: [0.57, 0.18] },
  { level: 40, rank: "Queen", image: heroine40, face: [0.52, 0.14] },
  { level: 45, rank: "Legend", image: heroine45, face: [0.51, 0.13] },
  { level: 50, rank: "Norse Goddess", image: heroine50, face: [0.55, 0.34] },
];

/**
 * Each hero's 11 looks (FR-HERO-01). The API decides the level, stage and rank; these lists
 * mirror its rank table (HeroLevels.Stages) so the page can show the whole ladder.
 */
export const HERO_STAGES: Record<HeroCharacter, HeroStage[]> = { male: MALE, female: FEMALE };

/** The look for a stage level from the API (falls back to the first). */
export function heroStage(stage: number, character: HeroCharacter = "male") {
  const stages = HERO_STAGES[character];
  return stages.find((s) => s.level === stage) ?? stages[0];
}

export function stageImage(stage: number, character: HeroCharacter = "male") {
  return heroStage(stage, character).image;
}

/** "142 Quests · 6 Sagas completed", with singulars. */
export function totalsText(quests: number, sagas: number) {
  const q = `${quests} ${quests === 1 ? "Quest" : "Quests"}`;
  const s = `${sagas} ${sagas === 1 ? "Saga" : "Sagas"}`;
  return `${q} · ${s} completed`;
}
