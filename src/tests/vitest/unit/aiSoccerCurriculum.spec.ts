import { describe, expect, it } from "vitest";
import { createSoccerTrainingLayout } from "@/features/aiSoccer/curriculum";
import {
  AI_SOCCER_TEST_LAYOUTS,
  SOCCER_BASIC_LAYOUT,
} from "@/features/aiSoccer/physics";
import {
  isBetterSoccerCheckpoint,
  SOCCER_VALIDATION_LAYOUTS,
} from "@/features/aiSoccer/validation";

describe("soccer practice curriculum", () => {
  it("uses reproducible nearby starts, then alternates the basic layout with varied starts", () => {
    const first = createSoccerTrainingLayout(1, 0, 0);
    expect(createSoccerTrainingLayout(1, 0, 0)).toEqual(first);
    expect(createSoccerTrainingLayout(2, 0, 0)).not.toEqual(first);
    expect(
      Math.hypot(first.agent.x - first.ball.x, first.agent.y - first.ball.y),
    ).toBeLessThan(15);
    for (const steps of [3000, 12_000, 23_999]) {
      expect(createSoccerTrainingLayout(1, 2, steps)).toEqual(
        SOCCER_BASIC_LAYOUT,
      );
      expect(createSoccerTrainingLayout(1, 3, steps)).not.toEqual(
        SOCCER_BASIC_LAYOUT,
      );
    }
    expect(createSoccerTrainingLayout(1, 3, 3000)).not.toEqual(
      createSoccerTrainingLayout(1, 3, 12_000),
    );
  });

  it("keeps every generated body inside the field and safely separated", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      for (const steps of [0, 2999, 3000, 11_999, 12_000, 23_999]) {
        for (let episode = 0; episode < 80; episode++) {
          const { agent, ball } = createSoccerTrainingLayout(
            seed,
            episode,
            steps,
          );
          expect(agent.x).toBeGreaterThanOrEqual(3);
          expect(agent.x).toBeLessThanOrEqual(97);
          expect(agent.y).toBeGreaterThanOrEqual(3);
          expect(agent.y).toBeLessThanOrEqual(61);
          expect(ball.x).toBeGreaterThanOrEqual(1.6);
          expect(ball.x).toBeLessThanOrEqual(98.4);
          expect(ball.y).toBeGreaterThanOrEqual(1.6);
          expect(ball.y).toBeLessThanOrEqual(62.4);
          expect(
            Math.hypot(agent.x - ball.x, agent.y - ball.y),
          ).toBeGreaterThan(4.6);
          expect(Number.isFinite(agent.heading)).toBe(true);
        }
      }
    }
  });

  it("keeps final application layouts separate from basic practice and checkpoint selection", () => {
    expect(SOCCER_VALIDATION_LAYOUTS).toHaveLength(5);
    const trainingChecks = [SOCCER_BASIC_LAYOUT, ...SOCCER_VALIDATION_LAYOUTS];
    for (const layout of AI_SOCCER_TEST_LAYOUTS)
      expect(trainingChecks).not.toContainEqual(layout);
  });

  it("selects checkpoints by basic success, validation success, then scoring time", () => {
    const saved = { basicGoal: true, goals: 2, ticks: 900, basicTicks: 400 };
    expect(isBetterSoccerCheckpoint(saved, null)).toBe(true);
    expect(
      isBetterSoccerCheckpoint({ ...saved, basicGoal: false, goals: 5 }, saved),
    ).toBe(false);
    expect(
      isBetterSoccerCheckpoint({ ...saved, goals: 3, ticks: 1500 }, saved),
    ).toBe(true);
    expect(isBetterSoccerCheckpoint({ ...saved, ticks: 899 }, saved)).toBe(
      true,
    );
    expect(isBetterSoccerCheckpoint({ ...saved, basicTicks: 399 }, saved)).toBe(
      true,
    );
    expect(isBetterSoccerCheckpoint(saved, saved)).toBe(false);
    expect(
      isBetterSoccerCheckpoint({ ...saved, goals: 1, ticks: 200 }, saved),
    ).toBe(false);
  });
});
