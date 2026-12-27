import type { SoccerLayout } from "./physics";

/** Checkpoint selection only. The final application layouts are never imported here. */
export const SOCCER_VALIDATION_LAYOUTS: SoccerLayout[] = [
  { agent: { x: 28, y: 29, heading: -Math.PI / 4 }, ball: { x: 54, y: 30 } },
  { agent: { x: 32, y: 35, heading: Math.PI / 4 }, ball: { x: 58, y: 34 } },
  { agent: { x: 24, y: 37, heading: -Math.PI / 2 }, ball: { x: 54, y: 35 } },
  { agent: { x: 34, y: 25, heading: Math.PI / 2 }, ball: { x: 61, y: 29 } },
  {
    agent: { x: 26, y: 43, heading: (-3 * Math.PI) / 4 },
    ball: { x: 60, y: 37 },
  },
];

export interface SoccerValidationScore {
  basicGoal: boolean;
  goals: number;
  ticks: number;
  basicTicks: number;
}

export const isBetterSoccerCheckpoint = (
  candidate: SoccerValidationScore,
  current: SoccerValidationScore | null,
) => {
  if (!candidate.basicGoal) return false;
  if (!current) return true;
  if (candidate.goals !== current.goals) return candidate.goals > current.goals;
  if (candidate.ticks !== current.ticks) return candidate.ticks < current.ticks;
  return candidate.basicTicks < current.basicTicks;
};
