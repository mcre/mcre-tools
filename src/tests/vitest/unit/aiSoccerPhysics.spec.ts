/* eslint-disable unicorn/no-array-callback-reference -- Number.isFinite safely ignores the extra callback arguments. */
import { describe, expect, it } from "vitest";
import { SOCCER_DISCOUNT } from "@/features/aiSoccer/constants";
import {
  AI_SOCCER_FIELD,
  AI_SOCCER_TEST_LAYOUTS,
  createSoccerWorld,
  observeSoccer,
  SOCCER_BASIC_LAYOUT,
  soccerPotential,
  stepSoccer,
  tickSoccerPhysics,
} from "@/features/aiSoccer/physics";

describe("AI soccer physics", () => {
  it("uses discounted potential shaping, zero terminal potential and bootstrap at time limits", () => {
    for (const outcome of ["normal", "goal", "timeout"]) {
      const world = createSoccerWorld();
      if (outcome === "goal") {
        world.ball.x = 101.5;
        world.ball.vx = 20;
      }
      if (outcome === "timeout") world.ticks = 1430;
      const before = soccerPotential(world);
      const result = stepSoccer(world, 0);
      const terminal = outcome === "goal";
      expect(result.reward).toBeCloseTo(
        (terminal ? 10 : 0) -
          0.01 +
          SOCCER_DISCOUNT * (terminal ? 0 : soccerPotential(world)) -
          before,
        12,
      );
      expect(result.terminated).toBe(terminal);
      expect(result.truncated).toBe(outcome === "timeout");
    }
  });
  it("keeps the ten application layouts separate from the basic layout", () => {
    expect(AI_SOCCER_TEST_LAYOUTS).toHaveLength(10);
    expect(AI_SOCCER_TEST_LAYOUTS).not.toContainEqual(SOCCER_BASIC_LAYOUT);
    expect(AI_SOCCER_TEST_LAYOUTS.at(-1)).toEqual({
      agent: { x: 26, y: 46, heading: (-3 * Math.PI) / 4 },
      ball: { x: 58, y: 38 },
    });
  });
  it("transfers more speed to the ball on faster approaching contacts", () => {
    const collide = (speed: number) => {
      const world = createSoccerWorld({
        agent: { x: 40, y: 32 },
        ball: { x: 44.5, y: 32 },
      });
      world.agent.vx = speed;
      tickSoccerPhysics(world, 0, 0);
      return world;
    };
    const slow = collide(5);
    const fast = collide(20);
    expect(slow.ball.vx).toBeGreaterThan(0);
    expect(fast.ball.vx).toBeGreaterThan(slow.ball.vx * 3);
    expect(fast.agent.vx).toBeLessThan(20);
    expect(fast.contacts).toBe(1);
  });

  it("does not add another impulse to separating circles and resolves coincident centers", () => {
    const world = createSoccerWorld({
      agent: { x: 40, y: 32 },
      ball: { x: 40, y: 32 },
    });
    tickSoccerPhysics(world, 0, 0);
    expect(
      Math.hypot(world.ball.x - world.agent.x, world.ball.y - world.agent.y),
    ).toBeGreaterThanOrEqual(4.59);
    expect(observeSoccer(world).every(Number.isFinite)).toBe(true);
    world.ball.vx = 10;
    tickSoccerPhysics(world, 0, 0);
    expect(world.ball.vx).toBeLessThan(10);
  });

  it("bounces at walls, decays motion, and scores only when the whole ball crosses the mouth", () => {
    const wall = createSoccerWorld();
    wall.ball.x = 99;
    wall.ball.y = 10;
    wall.ball.vx = 20;
    tickSoccerPhysics(wall, 0, 0);
    expect(wall.ball.vx).toBeLessThan(0);
    expect(wall.outcome).toBeNull();
    const goal = createSoccerWorld();
    goal.ball.x = 100;
    goal.ball.y = 32;
    goal.ball.vx = 20;
    tickSoccerPhysics(goal, 0, 0);
    expect(goal.outcome).toBeNull();
    for (let i = 0; i < 15; i++) tickSoccerPhysics(goal, 0, 0);
    expect(goal.outcome).toBe("goal");
    const post = createSoccerWorld();
    post.ball.x = 99;
    post.ball.y = AI_SOCCER_FIELD.goalTop;
    post.ball.vx = 20;
    tickSoccerPhysics(post, 0, 0);
    expect(post.ball.vx).toBeLessThan(0);
    const coast = createSoccerWorld();
    coast.ball.vx = 10;
    tickSoccerPhysics(coast, 0, 0);
    expect(coast.ball.vx).toBeGreaterThan(0);
    expect(coast.ball.vx).toBeLessThan(10);
  });

  it("bounds forward acceleration and ends at exactly 120 decisions", () => {
    const world = createSoccerWorld();
    world.agent.heading = Math.PI / 2;
    for (let i = 0; i < 120; i++) stepSoccer(world, 1);
    expect(world.outcome).toBe("timeout");
    expect(world.ticks).toBe(1440);
    expect(Math.hypot(world.agent.vx, world.agent.vy)).toBeLessThanOrEqual(
      22.00001,
    );
    expect(observeSoccer(world)).toHaveLength(12);
    expect(stepSoccer(world, 1).reward).toBe(0);
  });

  it("produces identical physics regardless of how rendering groups decisions", () => {
    const slow = createSoccerWorld();
    const fast = createSoccerWorld();
    const actions = Array.from({ length: 80 }, (_, i) => i % 5);
    for (const action of actions) stepSoccer(slow, action);
    for (let i = 0; i < actions.length; i += 8) {
      for (const action of actions.slice(i, i + 8)) stepSoccer(fast, action);
    }
    expect(fast).toEqual(slow);
  });

  it("moves only forward or backward relative to its heading and turns in place", () => {
    const make = () =>
      createSoccerWorld({
        agent: { x: 20, y: 20, heading: Math.PI / 2 },
        ball: { x: 70, y: 40 },
      });
    const forward = make();
    stepSoccer(forward, 1);
    expect(forward.agent.x).toBeCloseTo(20, 8);
    expect(forward.agent.y).toBeGreaterThan(20);
    const reverse = make();
    stepSoccer(reverse, 2);
    expect(reverse.agent.x).toBeCloseTo(20, 8);
    expect(reverse.agent.y).toBeLessThan(20);
    const left = make();
    const right = make();
    stepSoccer(left, 3);
    stepSoccer(right, 4);
    expect(left.agent.heading).toBeLessThan(Math.PI / 2);
    expect(right.agent.heading).toBeGreaterThan(Math.PI / 2);
    expect(left.agent.x).toBe(20);
    expect(left.agent.y).toBe(20);
    expect(right.agent.x).toBe(20);
    expect(right.agent.y).toBe(20);
    stepSoccer(right, 0);
    expect(right.agent.heading).toBeCloseTo(Math.PI / 2 + 0.25, 8);
    expect(() => stepSoccer(make(), 5)).toThrow(RangeError);
  });

  it("observes ball, goal, velocities and wall clearance in its own frame, with no absolute position or heading input", () => {
    const world = createSoccerWorld({
      agent: { x: 50, y: 32, heading: 0 },
      ball: { x: 60, y: 32 },
    });
    world.agent.vx = 10;
    world.ball.vx = 5;
    world.ball.vy = 2;
    const expected = [
      0.1,
      0,
      0.5,
      0,
      10 / 22,
      0,
      -5 / 40,
      2 / 40,
      0.47,
      0.29,
      0.47,
      0.29,
    ];
    expect(observeSoccer(world)).toHaveLength(12);
    for (const [i, value] of observeSoccer(world).entries())
      expect(value).toBeCloseTo(expected[i]!, 8);
    world.agent.heading = Math.PI / 2;
    world.agent.vx = 0;
    world.agent.vy = 10;
    world.ball.x = 50;
    world.ball.y = 42;
    world.ball.vx = -2;
    world.ball.vy = 5;
    const rotated = [
      0.1,
      0,
      0,
      -0.5,
      10 / 22,
      0,
      -5 / 40,
      2 / 40,
      0.29,
      0.47,
      0.29,
      0.47,
    ];
    for (const [i, value] of observeSoccer(world).entries())
      expect(value).toBeCloseTo(rotated[i]!, 8);
    world.agent.heading = -Math.PI + 1e-5;
    const beforeWrap = observeSoccer(world);
    world.agent.heading += 2 * Math.PI;
    for (const [i, value] of observeSoccer(world).entries())
      expect(value).toBeCloseTo(beforeWrap[i]!, 8);
  });

  it("uses ten distinct shared evaluation layouts with safe initial separation", () => {
    expect(AI_SOCCER_TEST_LAYOUTS).toHaveLength(10);
    expect(
      new Set(AI_SOCCER_TEST_LAYOUTS.map((layout) => JSON.stringify(layout)))
        .size,
    ).toBe(10);
    for (const layout of AI_SOCCER_TEST_LAYOUTS) {
      expect(
        Math.hypot(
          layout.agent.x - layout.ball.x,
          layout.agent.y - layout.ball.y,
        ),
      ).toBeGreaterThan(4.6);
      expect(createSoccerWorld(layout).outcome).toBeNull();
    }
  });
});
