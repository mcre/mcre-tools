/* eslint-disable unicorn/no-array-callback-reference -- Number.isFinite safely ignores the extra callback arguments. */
import { describe, expect, it, vi } from "vitest";
import {
  AI_SOCCER_TEST_LAYOUTS,
  createSoccerWorld,
  observeSoccer,
} from "@/features/aiSoccer/physics";
import {
  evaluateSoccerPolicy,
  SOCCER_TRAINING_LIMIT,
  SoccerTraining,
} from "@/features/aiSoccer/training";

describe("soccer learning acceptance", () => {
  it("checks frozen candidates in bounded slices without advancing learning", () => {
    const training = new SoccerTraining(1);
    training.steps = 499;
    vi.spyOn(training.dqn, "learn").mockImplementation(() => {});
    training.advance();
    expect(training.checkPending).toBe(true);
    const weights = [...training.dqn.online.weights];
    const replaySize = training.dqn.replaySize;
    const world = structuredClone(training.world);
    const decision = structuredClone(training.lastDecision);
    training.advanceCheck(1);
    expect(training.checkPending).toBe(true);
    expect(training.steps).toBe(500);
    expect(training.dqn.replaySize).toBe(replaySize);
    expect([...training.dqn.online.weights]).toEqual(weights);
    expect(training.world).toEqual(world);
    expect(training.lastDecision).toEqual(decision);
    let slices = 1;
    while (training.checkPending) {
      training.advanceCheck(8);
      expect(++slices).toBeLessThan(100);
    }
    expect(training.steps).toBe(500);
    expect(training.lastDecision?.observation).toHaveLength(12);
  });

  it("learns to score in at least four of five seeds within 24000 actions, improving on the untrained policies", () => {
    let before = 0;
    let after = 0;
    let applicationBefore = 0;
    let applicationAfter = 0;
    let applicationSeeds = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const training = new SoccerTraining(seed);
      before += Number(evaluateSoccerPolicy(training.dqn.online).goal);
      let firstContact: number | null = null;
      while (training.steps < SOCCER_TRAINING_LIMIT || training.checkPending) {
        training.advance();
        if (firstContact === null && training.totalContacts > 0)
          firstContact = training.steps;
      }
      const result = evaluateSoccerPolicy(training.policy);
      after += Number(result.goal);
      const transferBefore = AI_SOCCER_TEST_LAYOUTS.filter(
        (layout) => evaluateSoccerPolicy(training.initial, layout).goal,
      ).length;
      const transferAfter = AI_SOCCER_TEST_LAYOUTS.filter(
        (layout) => evaluateSoccerPolicy(training.policy, layout).goal,
      ).length;
      applicationBefore += transferBefore;
      applicationAfter += transferAfter;
      applicationSeeds += Number(transferAfter > 0);
      console.info(
        JSON.stringify({
          seed,
          before: evaluateSoccerPolicy(training.initial).goal,
          goal: result.goal,
          episodes: training.episodes,
          contacts: training.totalContacts,
          firstContact,
          transferBefore,
          transferAfter,
          bestAt: training.bestAt,
        }),
      );
      expect(training.steps).toBe(24_000);
      expect(training.history.length).toBeLessThanOrEqual(200);
      expect(training.totalContacts).toBeGreaterThan(0);
      expect(firstContact).not.toBeNull();
      expect(firstContact).toBeLessThanOrEqual(1200);
      expect(
        training.dqn.online
          .predict(observeSoccer(createSoccerWorld()))
          .every(Number.isFinite),
      ).toBe(true);
      const frozen = training.steps;
      training.advance();
      expect(training.steps).toBe(frozen);
    }
    expect(after).toBeGreaterThanOrEqual(4);
    expect(after).toBeGreaterThan(before);
    expect(applicationAfter).toBeGreaterThanOrEqual(10);
    expect(applicationAfter).toBeGreaterThan(applicationBefore);
    expect(applicationSeeds).toBeGreaterThanOrEqual(3);
  }, 120_000);
});
