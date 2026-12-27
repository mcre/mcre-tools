/* eslint-disable unicorn/no-array-callback-reference -- Number.isFinite safely ignores the extra callback arguments. */
import { describe, expect, it, vi } from "vitest";
import {
  createSoccerRandom,
  mirrorSoccerAction,
  mirrorSoccerObservation,
  SoccerDqn,
  SoccerNetwork,
  SoccerNStepBuffer,
  soccerTdTarget,
} from "@/features/aiSoccer/dqn";
import {
  createSoccerWorld,
  observeSoccer,
  stepSoccer,
} from "@/features/aiSoccer/physics";

const input = [0.2, -0.3, 0.4, 0.1, 0.1, -0.2, 0.05, 0.04, 0.2, 0.1, -0.2, 0.3];
describe("small soccer DQN", () => {
  it("pairs each sampled experience with its reflection in a 32-item learning batch", () => {
    const dqn = new SoccerDqn(1);
    for (let i = 0; i < 512; i++)
      dqn.remember({
        state: [i / 512, ...input.slice(1)],
        action: 3,
        reward: 1,
        next: input,
        terminated: true,
      });
    const random = vi
      .spyOn(dqn, "random")
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.5)
      .mockReturnValue(0.75);
    const loss = vi.spyOn(dqn.online, "lossGradient");
    dqn.learn();
    expect(random).toHaveBeenCalledTimes(16);
    expect(loss).toHaveBeenCalledTimes(32);
    for (let b = 0; b < 32; b += 2) {
      const original = loss.mock.calls[b]!;
      const reflected = loss.mock.calls[b + 1]!;
      expect(reflected[0]).toEqual(mirrorSoccerObservation(original[0]));
      expect(reflected[1]).toBe(mirrorSoccerAction(original[1]));
      expect(reflected[2]).toBe(original[2]);
    }
  });

  it("applies the configured Adam learning rate", () => {
    const slow = new SoccerNetwork(() => 0.5, 0.001);
    const fast = new SoccerNetwork(() => 0.5, 0.003);
    const gradient = new Float64Array(slow.weights.length);
    gradient[576] = 0.5;
    slow.applyGradient(gradient);
    fast.applyGradient(gradient);
    expect(fast.weights[576]).toBeCloseTo(slow.weights[576]! * 3, 10);
  });

  it("reflects replay observations and actions without changing the soccer dynamics or rewards", () => {
    const world = createSoccerWorld({
      agent: { x: 40, y: 39, heading: -Math.PI / 4 },
      ball: { x: 44.5, y: 35 },
    });
    const reflected = createSoccerWorld({
      agent: { x: 40, y: 25, heading: Math.PI / 4 },
      ball: { x: 44.5, y: 29 },
    });
    expect(mirrorSoccerObservation(mirrorSoccerObservation(input))).toEqual(
      input,
    );
    expect([0, 1, 2, 3, 4].map(mirrorSoccerAction)).toEqual([0, 1, 2, 4, 3]);
    for (let i = 0; i < 80; i++) {
      const action = i < 30 ? 1 : i % 5;
      const actual = stepSoccer(world, action);
      const mirrored = stepSoccer(reflected, mirrorSoccerAction(action));
      expect(mirrored.reward).toBeCloseTo(actual.reward, 10);
      expect(reflected.outcome).toBe(world.outcome);
      const expected = mirrorSoccerObservation(observeSoccer(world));
      for (const [index, value] of observeSoccer(reflected).entries())
        expect(value).toBeCloseTo(expected[index]!, 10);
    }
    expect(world.contacts).toBeGreaterThan(0);
    expect(reflected.contacts).toBe(world.contacts);
  });

  it("accumulates three discounted rewards and flushes at goals or time limits without crossing episodes", () => {
    const buffer = new SoccerNStepBuffer();
    const make = (reward: number, terminated = false, truncated = false) => ({
      state: [reward],
      action: 1,
      reward,
      next: [reward + 1],
      terminated,
      truncated,
    });
    expect(buffer.push(make(1))).toEqual([]);
    expect(buffer.push(make(2))).toEqual([]);
    const full = buffer.push(make(3));
    expect(full).toHaveLength(1);
    expect(full[0]).toMatchObject({ state: [1], next: [4], terminated: false });
    expect(full[0]!.reward).toBeCloseTo(1 + 0.99 * 2 + 0.99 ** 2 * 3);
    expect(full[0]!.discount).toBeCloseTo(0.99 ** 3);
    const terminal = buffer.push(make(4, true));
    expect(terminal).toHaveLength(3);
    expect(terminal.every((item) => item.terminated)).toBe(true);
    expect(terminal[0]!.reward).toBeCloseTo(2 + 0.99 * 3 + 0.99 ** 2 * 4);
    expect(buffer.push(make(10))).toEqual([]);
    const timeout = buffer.push(make(20, false, true));
    expect(timeout).toHaveLength(2);
    expect(timeout[0]!.reward).toBeCloseTo(10 + 0.99 * 20);
    expect(timeout[0]).toMatchObject({ next: [21], terminated: false });
    expect(timeout[0]!.discount).toBeCloseTo(0.99 ** 2);
    expect(buffer.push(make(50))).toEqual([]);
  });

  it("matches finite difference gradients for input, hidden bias, output weights, and output bias", () => {
    const network = new SoccerNetwork(createSoccerRandom(17));
    const { gradient } = network.lossGradient(input, 2, 0.6);
    for (const index of [0, 39, 384, 419, 480, 578]) {
      const original = network.weights[index]!;
      const delta = 1e-4;
      network.weights[index] = original + delta;
      const plus = network.lossGradient(input, 2, 0.6).loss;
      network.weights[index] = original - delta;
      const minus = network.lossGradient(input, 2, 0.6).loss;
      network.weights[index] = original;
      expect(gradient[index]).toBeCloseTo((plus - minus) / (2 * delta), 3);
    }
  });

  it("reduces Huber loss and keeps copied networks independent", () => {
    const network = new SoccerNetwork(createSoccerRandom(4));
    const copy = network.clone();
    const before = network.lossGradient(input, 3, 1).loss;
    for (let i = 0; i < 80; i++)
      network.applyGradient(network.lossGradient(input, 3, 1).gradient);
    expect(network.lossGradient(input, 3, 1).loss).toBeLessThan(before / 10);
    expect(copy.weights).not.toEqual(network.weights);
    expect([...network.weights].every(Number.isFinite)).toBe(true);
  });

  it("bootstraps a time limit but never a goal", () => {
    expect(soccerTdTarget(2, 5, true)).toBe(2);
    expect(soccerTdTarget(2, 5, false)).toBeCloseTo(6.95);
    expect(soccerTdTarget(2, 5, false, 0.99 ** 3)).toBeCloseTo(
      2 + 5 * 0.99 ** 3,
    );
    expect(soccerTdTarget(2, 5, true, 0.99 ** 3)).toBe(2);
  });

  it("uses the actual multi-step discount when updating a sampled transition", () => {
    const dqn = new SoccerDqn(1);
    for (let i = 0; i < 515; i++)
      dqn.remember({
        state: input,
        action: 1,
        reward: 1,
        next: input,
        terminated: false,
        truncated: i === 514,
      });
    vi.spyOn(dqn, "random").mockReturnValue(0);
    vi.spyOn(dqn.online, "predict").mockReturnValue([1, 0, 0, 0, 0]);
    vi.spyOn(dqn.target, "predict").mockReturnValue([5, 0, 0, 0, 0]);
    const loss = vi.spyOn(dqn.online, "lossGradient");
    dqn.learn();
    expect(loss.mock.calls[0]![2]).toBeCloseTo(
      1 + 0.99 + 0.99 ** 2 + 5 * 0.99 ** 3,
    );
  });

  it("bounds replay storage, decays exploration, synchronizes targets, and freezes evaluation", () => {
    const dqn = new SoccerDqn(12);
    expect(dqn.exploration(0)).toBe(1);
    expect(dqn.exploration(12_000)).toBeCloseTo(0.05);
    expect(dqn.exploration(24_000)).toBeCloseTo(0.05);
    for (let i = 0; i < 20_005; i++)
      dqn.remember({
        state: input,
        action: 2,
        reward: 1,
        next: input,
        terminated: true,
      });
    expect(dqn.replaySize).toBe(20_000);
    dqn.learn();
    expect(dqn.online.weights).not.toEqual(dqn.target.weights);
    dqn.syncTarget();
    expect(dqn.online.weights).toEqual(dqn.target.weights);
    const before = Array.from(dqn.online.weights);
    dqn.chooseAction(input, 0);
    expect(Array.from(dqn.online.weights)).toEqual(before);
  });
  it("verifies every active gradient, including the selected output weights and bias", () => {
    const network = new SoccerNetwork(createSoccerRandom(31));
    const { gradient } = network.lossGradient(input, 2, 0.8);
    const active = Array.from(gradient.entries()).filter(
      ([, value]) => Math.abs(value) > 1e-8,
    );
    expect(active.length).toBeGreaterThan(30);
    expect(gradient[578]).not.toBe(0);
    for (const [index, value] of active) {
      const original = network.weights[index]!;
      network.weights[index] = original + 1e-5;
      const plus = network.lossGradient(input, 2, 0.8).loss;
      network.weights[index] = original - 1e-5;
      const minus = network.lossGradient(input, 2, 0.8).loss;
      network.weights[index] = original;
      expect(value).toBeCloseTo((plus - minus) / 2e-5, 4);
    }
  });
  it("reports actual random choices separately from the most valued action", () => {
    const dqn = new SoccerDqn(1);
    dqn.online.weights.fill(0);
    for (let action = 0; action < 5; action++)
      dqn.online.weights[576 + action] = action;
    vi.spyOn(dqn, "random").mockReturnValue(0);
    expect(dqn.decide(input, 1)).toEqual({
      action: 0,
      greedyAction: 4,
      exploring: true,
      values: [0, 1, 2, 3, 4],
    });
    expect(dqn.decide(input, 0)).toEqual({
      action: 4,
      greedyAction: 4,
      exploring: false,
      values: [0, 1, 2, 3, 4],
    });
  });
});
