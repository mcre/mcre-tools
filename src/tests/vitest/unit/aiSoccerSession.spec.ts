import type { SoccerWorld } from "@/features/aiSoccer/physics";
import { describe, expect, it } from "vitest";
import { createSoccerWorld, observeSoccer } from "@/features/aiSoccer/physics";
import { SoccerSession } from "@/features/aiSoccer/session";

const recordedGoal = () => {
  const start = createSoccerWorld();
  const moving = structuredClone(start);
  moving.ticks = 12;
  moving.agent.x += 1;
  const goal = structuredClone(moving);
  goal.ticks = 24;
  goal.ball.x = 102;
  goal.outcome = "goal" as const;
  const decision = {
    action: 1,
    greedyAction: 1,
    exploring: false,
    values: [0, 1, 0, 0, 0],
    observation: observeSoccer(start),
    reward: 0,
  };
  return {
    frames: [
      { world: start, decision: null },
      { world: moving, decision },
      { world: goal, decision: { ...decision, reward: 10 } },
    ],
    collisions: [{ sequence: 1, tick: 12, x: 40, y: 32 }],
    duration: 0.2,
  };
};

const trainPastWarmup = (session: SoccerSession) => {
  session.command({ id: 1, type: "start" });
  for (let i = 0; i < 1000 && session.training.steps < 640; i++) {
    session.advanceTime(25);
  }
  expect(session.training.steps).toBe(640);
  expect(session.training.dqn.replaySize).toBeGreaterThanOrEqual(512);
  expect(session.training.dqn.online.weights).not.toEqual(
    session.training.initial.weights,
  );
};

describe("soccer worker session", () => {
  it("starts idle, advances according to speed, and pauses without catch-up", () => {
    const session = new SoccerSession(1);
    session.advanceTime(1000);
    expect(session.snapshot(0).steps).toBe(0);
    session.command({ id: 1, type: "start" });
    session.advanceTime(100);
    expect(session.snapshot(1).steps).toBe(4);
    session.command({ id: 2, type: "pause" });
    session.advanceTime(10_000);
    expect(session.snapshot(2).steps).toBe(4);
    session.command({ id: 3, type: "speed", speed: 8 });
    session.command({ id: 4, type: "start" });
    session.advanceTime(100);
    expect(session.snapshot(4).steps).toBe(12);
  });

  it.each([1, 4, 8])(
    "does not accumulate training time while a checkpoint runs or finishes at %sx",
    (speed) => {
      const session = new SoccerSession(1);
      session.training.steps = 499;
      session.training.dqn.online.weights.fill(0);
      session.command({ id: 1, type: "speed", speed });
      session.command({ id: 2, type: "start" });
      session.advanceTime(100 / speed);
      expect(session.training.checkPending).toBe(true);
      const checkedWorld = session.snapshot(2).world;

      for (let i = 0; i < 100 && session.training.checkPending; i++) {
        session.advanceTime(100);
        expect(session.snapshot(2).steps).toBe(500);
        expect(session.snapshot(2).world).toEqual(checkedWorld);
      }
      expect(session.training.checkPending).toBe(false);
      expect(session.isRunning).toBe(true);
      session.advanceTime(0);
      expect(session.snapshot(2).steps).toBe(500);
      session.advanceTime(100 / speed);
      expect(session.snapshot(2).steps).toBe(501);
    },
  );

  it("freezes training and evaluates identical shared layouts against the initial model", () => {
    const session = new SoccerSession(1);
    session.command({ id: 1, type: "start" });
    session.advanceTime(100);
    const before = session.snapshot(1).steps;
    const weights = Array.from(session.training.dqn.online.weights);
    session.command({
      id: 2,
      type: "evaluate",
      scope: "application",
      instant: true,
    });
    for (let i = 0; i < 100; i++) session.advanceTime(100);
    const snapshot = session.snapshot(2);
    expect(snapshot.test?.complete).toBe(true);
    expect(snapshot.test?.total).toBe(10);
    expect(snapshot.test?.after).toBe(snapshot.test?.before);
    expect(snapshot.steps).toBe(before);
    expect(Array.from(session.training.dqn.online.weights)).toEqual(weights);
    expect(snapshot.running).toBe(false);
  });

  it("makes completion bounded by action count, independent of display speed", () => {
    const session = new SoccerSession(3);
    session.training.steps = 23_998;
    session.command({ id: 1, type: "start" });
    session.advanceTime(1000);
    expect(session.snapshot(1).steps).toBe(24_000);
    for (let i = 0; i < 1000 && session.training.checkPending; i++) {
      session.advanceTime(8);
      expect(session.snapshot(1).steps).toBe(24_000);
    }
    expect(session.training.checkPending).toBe(false);
    expect(session.snapshot(1).running).toBe(false);
    session.command({ id: 2, type: "start" });
    expect(session.snapshot(2).running).toBe(false);
    expect(() => session.command({ id: 3, type: "speed", speed: 100 })).toThrow(
      RangeError,
    );
  });
  it("reports the decision values from before the action and does not change learning when observed", () => {
    const session = new SoccerSession(1);
    const control = new SoccerSession(1);
    expect(session.snapshot(0).decision).toBeNull();
    const values = session.training.dqn.online.predict(
      observeSoccer(session.training.world),
    );
    session.command({ id: 1, type: "start" });
    control.command({ id: 1, type: "start" });
    session.advanceTime(25);
    control.advanceTime(25);
    const decision = session.snapshot(1).decision!;
    expect(decision.values).toEqual(values);
    expect(decision.exploring).toBe(true);
    expect(decision.values).toHaveLength(5);
    expect(Number.isFinite(decision.reward)).toBe(true);
    decision.values[0] = 999;
    expect(session.snapshot(1).decision!.values[0]).not.toBe(999);
    for (let i = 0; i < 20; i++) session.snapshot(1);
    session.advanceTime(200);
    control.advanceTime(200);
    expect(session.snapshot(1)).toEqual(control.snapshot(1));
  });

  it("uses the frozen test policy for displayed values and shows no exploration during tests", () => {
    const session = new SoccerSession(1);
    session.training.dqn.online.weights.fill(0);
    session.training.dqn.online.weights[577] = 2;
    session.command({
      id: 1,
      type: "evaluate",
      scope: "basic",
      instant: false,
    });
    session.training.dqn.online.weights.fill(99);
    session.advanceTime(100);
    const snapshot = session.snapshot(1);
    expect(snapshot.exploration).toBe(0);
    expect(snapshot.decision).toMatchObject({
      action: 1,
      greedyAction: 1,
      exploring: false,
    });
    expect(snapshot.decision!.values).toEqual([0, 2, 0, 0, 0]);
  });

  it("resumes an unfinished test in place even after training has reached its limit", () => {
    const session = new SoccerSession(1, 17);
    session.training.steps = 24_000;
    session.command({
      id: 1,
      type: "evaluate",
      scope: "basic",
      instant: false,
    });
    session.advanceTime(100);
    session.command({ id: 2, type: "pause" });
    const paused = session.snapshot(2);
    session.advanceTime(30_000);
    expect(session.snapshot(2)).toEqual(paused);
    session.command({ id: 3, type: "start" });
    expect(session.isRunning).toBe(true);
    session.advanceTime(100);
    const resumed = session.snapshot(3);
    expect(resumed.mode).toBe("basic");
    expect(resumed.world.ticks).toBe(paused.world.ticks + 12);
    expect(resumed.test).toEqual(paused.test);
    expect(resumed.steps).toBe(24_000);
    expect(resumed.runId).toBe(17);
  });

  it("keeps a completed test intact when resume is requested", () => {
    const session = new SoccerSession(1);
    session.command({ id: 1, type: "evaluate", scope: "basic", instant: true });
    for (let i = 0; i < 5; i++) session.advanceTime(100);
    const completed = session.snapshot(1);
    expect(completed.test?.complete).toBe(true);
    session.command({ id: 2, type: "start" });
    session.advanceTime(1000);
    expect(session.snapshot(2)).toEqual({ ...completed, id: 2 });
  });

  it("returns to the suspended training world without starting it", () => {
    const session = new SoccerSession(2);
    session.command({ id: 1, type: "start" });
    session.advanceTime(200);
    const training = session.snapshot(1);
    session.command({
      id: 2,
      type: "evaluate",
      scope: "basic",
      instant: false,
    });
    session.advanceTime(300);
    session.command({ id: 3, type: "return-training" });
    const returned = session.snapshot(3);
    expect(returned.mode).toBe("training");
    expect(returned.running).toBe(false);
    expect(returned.world).toEqual(training.world);
    expect(returned.test).toBeNull();
    expect(returned.steps).toBe(training.steps);
    session.advanceTime(10_000);
    expect(session.snapshot(3)).toEqual(returned);
  });

  it("plays recorded frames at normal speed, pauses in place, then restores training without changing learning", () => {
    const session = new SoccerSession(2, 42);
    const control = new SoccerSession(2, 42);
    for (const item of [session, control]) trainPastWarmup(item);
    const before = session.snapshot(1);
    const weights = Array.from(session.training.dqn.online.weights);
    session.training.learnedClip = recordedGoal();
    session.command({
      id: 2,
      type: "replay",
      source: "learned",
      instant: false,
    });
    const playbackEpisode = session.snapshot(2).episodeId;
    expect(playbackEpisode).not.toBe(before.episodeId);
    session.advanceTime(100);
    const playing = session.snapshot(2);
    expect(playing.mode).toBe("replay");
    expect(playing.replay.position).toBeCloseTo(0.1);
    expect(playing.world.ticks).toBe(12);
    expect(playing.decision?.observation).toEqual(
      recordedGoal().frames[1]!.decision!.observation,
    );
    expect(playing.visual.collisions).toEqual(recordedGoal().collisions);
    expect(playing.steps).toBe(before.steps);
    expect(session.training.world).toEqual(before.world);
    expect(Array.from(session.training.dqn.online.weights)).toEqual(weights);
    expect(session.training.dqn.replaySize).toBe(
      control.training.dqn.replaySize,
    );
    session.command({ id: 3, type: "pause" });
    const paused = session.snapshot(3);
    session.advanceTime(10_000);
    expect(session.snapshot(3)).toEqual(paused);
    session.command({ id: 4, type: "start" });
    session.advanceTime(100);
    expect(session.snapshot(4).mode).toBe("replay");
    expect(session.snapshot(4).world.outcome).toBe("goal");
    session.advanceTime(600);
    const restored = session.snapshot(4);
    expect(restored.mode).toBe("training");
    expect(restored.running).toBe(false);
    expect(restored.world).toEqual(before.world);
    expect(restored.history).toEqual(before.history);
    expect(restored.episodes).toBe(before.episodes);
    expect(restored.contacts).toBe(before.contacts);
    expect(restored.firstSuccessAt).toBe(before.firstSuccessAt);
    expect(restored.episodeId).not.toBe(playbackEpisode);
    expect(session.training.dqn.random()).toBe(control.training.dqn.random());
    session.command({ id: 5, type: "start" });
    session.advanceTime(100);
    control.advanceTime(100);
    expect(session.training.world).toEqual(control.training.world);
    expect(session.training.dqn.online.weights).toEqual(
      control.training.dqn.online.weights,
    );
  });

  it("preserves trained weights, replay and random state through an interrupted test and training resume", () => {
    const session = new SoccerSession(2);
    const control = new SoccerSession(2);
    for (const item of [session, control]) trainPastWarmup(item);
    const before = session.snapshot(1);
    session.command({
      id: 2,
      type: "evaluate",
      scope: "application",
      instant: false,
    });
    session.advanceTime(200);
    session.command({ id: 3, type: "pause" });
    const paused = session.snapshot(3);
    expect(paused.test?.complete).toBe(false);
    session.advanceTime(30_000);
    expect(session.snapshot(3)).toEqual(paused);
    expect(session.training.world).toEqual(before.world);
    expect(session.training.dqn.online.weights).toEqual(
      control.training.dqn.online.weights,
    );
    expect(session.training.dqn.target.weights).toEqual(
      control.training.dqn.target.weights,
    );
    expect(session.training.dqn.replaySize).toBe(
      control.training.dqn.replaySize,
    );
    expect(session.training.dqn.random()).toBe(control.training.dqn.random());

    session.command({ id: 4, type: "return-training" });
    expect(session.snapshot(4).world).toEqual(before.world);
    expect(session.snapshot(4).history).toEqual(before.history);
    session.command({ id: 5, type: "start" });
    session.advanceTime(100);
    control.advanceTime(100);
    expect(session.training.world).toEqual(control.training.world);
    expect(session.training.dqn.online.weights).toEqual(
      control.training.dqn.online.weights,
    );
    expect(session.training.dqn.target.weights).toEqual(
      control.training.dqn.target.weights,
    );
  });

  it("rejects unavailable replays and leaves an unfinished evaluation intact", () => {
    const session = new SoccerSession(1);
    const idle = session.snapshot(0);
    session.command({
      id: 1,
      type: "replay",
      source: "last-goal",
      instant: false,
    });
    expect(session.snapshot(1)).toEqual({ ...idle, id: 1 });
    session.training.learnedClip = recordedGoal();
    session.command({
      id: 2,
      type: "evaluate",
      scope: "application",
      instant: false,
    });
    session.advanceTime(100);
    session.command({ id: 3, type: "pause" });
    const unfinished = session.snapshot(3);
    session.command({
      id: 4,
      type: "replay",
      source: "learned",
      instant: false,
    });
    expect(session.snapshot(4)).toEqual({ ...unfinished, id: 4 });
  });

  it("restores a finished test and can replay after the training cap", () => {
    const session = new SoccerSession(1);
    session.training.steps = 24_000;
    session.training.lastGoalClip = recordedGoal();
    session.command({ id: 1, type: "evaluate", scope: "basic", instant: true });
    for (let i = 0; i < 5; i++) session.advanceTime(100);
    const completed = session.snapshot(1);
    session.command({
      id: 2,
      type: "replay",
      source: "last-goal",
      instant: false,
    });
    session.advanceTime(100);
    session.command({ id: 3, type: "pause" });
    session.command({ id: 4, type: "start" });
    expect(session.snapshot(4).running).toBe(true);
    session.command({ id: 5, type: "end-replay" });
    const restored = session.snapshot(5);
    expect(restored.mode).toBe("basic");
    expect(restored.running).toBe(false);
    expect(restored.test).toEqual(completed.test);
    expect(restored.world).toEqual(completed.world);
    expect(restored.steps).toBe(24_000);
  });

  it("skips replay motion in instant mode and preserves only availability and a bounded visual window", () => {
    const session = new SoccerSession(1);
    session.training.learnedClip = recordedGoal();
    session.command({ id: 1, type: "start" });
    session.advanceTime(100);
    const original = session.snapshot(1);
    session.command({
      id: 2,
      type: "replay",
      source: "learned",
      instant: true,
    });
    const instant = session.snapshot(2);
    expect(instant.mode).toBe("training");
    expect(instant.running).toBe(false);
    expect(instant.world).toEqual(original.world);
    expect(instant.replay).toMatchObject({
      availableLearned: true,
      availableLastGoal: false,
      source: null,
      position: 0.2,
      duration: 0.2,
    });

    const long = recordedGoal();
    long.duration = 12;
    long.frames = Array.from({ length: 361 }, (_, i) => {
      const world = createSoccerWorld();
      world.ticks = i * 4;
      return { world, decision: null };
    });
    long.collisions = [
      { sequence: 1, tick: 4, x: 40, y: 32 },
      { sequence: 2, tick: 540, x: 50, y: 32 },
    ];
    session.training.learnedClip = long;
    session.command({
      id: 3,
      type: "replay",
      source: "learned",
      instant: false,
    });
    session.advanceTime(5000);
    const snapshot = session.snapshot(3);
    expect(snapshot.world.ticks).toBe(600);
    expect(snapshot.visual.frames.length).toBeLessThanOrEqual(25);
    expect(
      snapshot.visual.frames.every((frame) => frame.world.ticks >= 504),
    ).toBe(true);
    expect(snapshot.visual.collisions).toEqual([long.collisions[1]]);
    snapshot.visual.frames[0]!.world.agent.x = 999;
    expect(session.snapshot(3).visual.frames[0]!.world.agent.x).not.toBe(999);
  });

  it("replaces the shared last-goal clip when an evaluation scores", () => {
    const session = new SoccerSession(1);
    const previous = recordedGoal();
    session.training.lastGoalClip = previous;
    session.command({
      id: 1,
      type: "evaluate",
      scope: "basic",
      instant: false,
    });
    // Put the ongoing episode one physical step before a goal.
    const world = (session as unknown as { evaluationWorld: SoccerWorld })
      .evaluationWorld;
    world.ball.x = 101.5;
    world.ball.vx = 20;
    session.advanceTime(100);
    expect(session.snapshot(1).test?.after).toBe(1);
    expect(session.training.lastGoalClip).not.toBe(previous);
    expect(session.training.lastGoalClip!.frames.at(-1)!.world.outcome).toBe(
      "goal",
    );
    session.command({
      id: 2,
      type: "replay",
      source: "last-goal",
      instant: false,
    });
    expect(session.snapshot(2).replay.duration).toBe(
      session.training.lastGoalClip!.duration,
    );
  });
});
