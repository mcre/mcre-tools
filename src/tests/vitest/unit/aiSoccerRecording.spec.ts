import { describe, expect, it } from "vitest";
import { createSoccerWorld, observeSoccer } from "@/features/aiSoccer/physics";
import { SoccerRecorder } from "@/features/aiSoccer/recording";

const decision = (world: ReturnType<typeof createSoccerWorld>, action = 0) => ({
  values: [0, 1, 2, 3, 4],
  action,
  greedyAction: action,
  exploring: false,
  reward: 0,
  observation: observeSoccer(world),
});
describe("soccer recording", () => {
  it("records actual physics at 30 Hz, includes the terminal tick and pairs each decision with its observation", () => {
    const world = createSoccerWorld();
    world.ball.x = 100;
    world.ball.vx = 20;
    const recorder = new SoccerRecorder(world);
    const input = decision(world);
    const result = recorder.step(world, input);
    const clip = recorder.clip();
    expect(world.outcome).toBe("goal");
    expect(clip.frames.map((f) => f.world.ticks)).toEqual([
      0,
      4,
      8,
      world.ticks,
    ]);
    expect(world.ticks % 4).not.toBe(0);
    expect(clip.duration).toBe(world.ticks / 120);
    expect(clip.frames.at(-1)!.world).toEqual(world);
    expect(clip.frames.at(-1)!.decision).toMatchObject({
      observation: input.observation,
      values: input.values,
      reward: result.reward,
    });
    input.observation[0] = 999;
    clip.frames.at(-1)!.world.ball.x = 999;
    expect(recorder.clip().frames.at(-1)!.world.ball.x).not.toBe(999);
    expect(recorder.lastDecision!.observation[0]).not.toBe(999);
  });
  it("keeps only the latest 0.8 seconds in visual notifications while keeping a bounded full episode clip", () => {
    const world = createSoccerWorld();
    const recorder = new SoccerRecorder(world);
    for (let i = 0; i < 120; i++) recorder.step(world, decision(world));
    expect(recorder.clip().frames).toHaveLength(361);
    expect(recorder.clip().duration).toBe(12);
    expect(recorder.visual().frames).toHaveLength(25);
    expect(recorder.visual().frames[0]!.world.ticks).toBe(1344);
    expect(
      recorder
        .visual(120)
        .frames.every((f) => f.world.ticks >= 24 && f.world.ticks <= 120),
    ).toBe(true);
  });
  it("records the contact point at the physical impulse, independent of display grouping", () => {
    const world = createSoccerWorld({
      agent: { x: 40, y: 32 },
      ball: { x: 44.5, y: 32 },
    });
    world.agent.vx = 20;
    const recorder = new SoccerRecorder(world);
    recorder.step(world, decision(world));
    const collision = recorder.clip().collisions[0]!;
    expect(collision).toMatchObject({ sequence: 1, tick: 1, y: 32 });
    expect(collision.x).toBeGreaterThan(42);
    expect(collision.x).toBeLessThan(44);
    expect(recorder.visual().collisions).toEqual(recorder.clip().collisions);
  });
});
