import { SOCCER_DISCOUNT } from "./constants";

export const createSoccerRandom = (seed: number) => () => {
  seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
  return seed / 4_294_967_296;
};
const INPUTS = 12;
const HIDDEN = 32;
const OUTPUTS = 5;
const HIDDEN_BIAS = INPUTS * HIDDEN;
const OUTPUT_WEIGHTS = HIDDEN_BIAS + HIDDEN;
const OUTPUT_BIAS = OUTPUT_WEIGHTS + HIDDEN * OUTPUTS;
const PARAMETERS = OUTPUT_BIAS + OUTPUTS;
/** Tiny 12 -> 32 ReLU -> 5 network, Huber loss and Adam. No pretrained policy. */
export class SoccerNetwork {
  weights = new Float64Array(PARAMETERS);
  private firstMoment = new Float64Array(PARAMETERS);
  private secondMoment = new Float64Array(PARAMETERS);
  private updates = 0;
  constructor(
    random: () => number,
    private readonly learningRate = 0.003,
  ) {
    for (let i = 0; i < HIDDEN_BIAS; i++)
      this.weights[i] = (random() * 2 - 1) * Math.sqrt(6 / INPUTS);
    for (let i = OUTPUT_WEIGHTS; i < OUTPUT_BIAS; i++)
      this.weights[i] = (random() * 2 - 1) * Math.sqrt(6 / HIDDEN) * 0.2;
  }

  predict(input: readonly number[]) {
    return Array.from(this.forward(input).output);
  }

  lossGradient(input: readonly number[], action: number, target: number) {
    const { hidden, output } = this.forward(input);
    const error = output[action]! - target;
    const derivative = Math.max(-1, Math.min(1, error));
    const gradient = new Float64Array(PARAMETERS);
    gradient[OUTPUT_BIAS + action] = derivative;
    for (let h = 0; h < HIDDEN; h++) {
      const index = OUTPUT_WEIGHTS + action * HIDDEN + h;
      gradient[index] = derivative * hidden[h]!;
      if (hidden[h]! <= 0) continue;
      const back = derivative * this.weights[index]!;
      gradient[HIDDEN_BIAS + h] = back;
      for (let i = 0; i < INPUTS; i++)
        gradient[h * INPUTS + i] = back * input[i]!;
    }
    return {
      loss: Math.abs(error) <= 1 ? (error * error) / 2 : Math.abs(error) - 0.5,
      gradient,
    };
  }

  applyGradient(gradient: Float64Array) {
    this.updates++;
    const correction1 = 1 - 0.9 ** this.updates;
    const correction2 = 1 - 0.999 ** this.updates;
    for (let i = 0; i < PARAMETERS; i++) {
      const g = Math.max(-5, Math.min(5, gradient[i]!));
      const m = (this.firstMoment[i] = 0.9 * this.firstMoment[i]! + 0.1 * g);
      const v = (this.secondMoment[i] =
        0.999 * this.secondMoment[i]! + 0.001 * g * g);
      this.weights[i] =
        this.weights[i]! -
        (this.learningRate * (m / correction1)) /
          (Math.sqrt(v / correction2) + 1e-8);
    }
  }

  clone() {
    const network = new SoccerNetwork(() => 0.5, this.learningRate);
    network.weights.set(this.weights);
    return network;
  }

  private forward(input: readonly number[]) {
    const hidden = new Float64Array(HIDDEN);
    const output = new Float64Array(OUTPUTS);
    for (let h = 0; h < HIDDEN; h++) {
      let value = this.weights[HIDDEN_BIAS + h]!;
      for (let i = 0; i < INPUTS; i++)
        value += this.weights[h * INPUTS + i]! * input[i]!;
      hidden[h] = Math.max(0, value);
    }
    for (let a = 0; a < OUTPUTS; a++) {
      let value = this.weights[OUTPUT_BIAS + a]!;
      for (let h = 0; h < HIDDEN; h++)
        value += this.weights[OUTPUT_WEIGHTS + a * HIDDEN + h]! * hidden[h]!;
      output[a] = value;
    }
    return { hidden, output };
  }
}
interface Experience {
  state: number[];
  action: number;
  reward: number;
  next: number[];
  terminated: boolean;
  truncated?: boolean;
}
interface ReplayExperience extends Experience {
  discount: number;
}

/** Reflection across the field centerline preserves physics and the goal. */
export const mirrorSoccerObservation = (observation: readonly number[]) => {
  const mirrored = [...observation];
  for (const index of [1, 3, 5, 7]) mirrored[index] = -mirrored[index]!;
  mirrored[9] = observation[11]!;
  mirrored[11] = observation[9]!;
  return mirrored;
};
export const mirrorSoccerAction = (action: number) =>
  action === 3 ? 4 : action === 4 ? 3 : action;

/** Three-step returns propagate sparse goals, flushing at every episode boundary. */
export class SoccerNStepBuffer {
  private pending: Experience[] = [];

  push(experience: Experience): ReplayExperience[] {
    this.pending.push({
      ...experience,
      state: [...experience.state],
      next: [...experience.next],
    });
    const ready: ReplayExperience[] = [];
    const boundary = experience.terminated || experience.truncated;
    while (this.pending.length >= 3 || (boundary && this.pending.length > 0)) {
      const items = this.pending.slice(0, 3);
      const first = items[0]!;
      const last = items.at(-1)!;
      ready.push({
        state: first.state,
        action: first.action,
        reward: items.reduce(
          (total, item, index) =>
            total + SOCCER_DISCOUNT ** index * item.reward,
          0,
        ),
        next: last.next,
        terminated: last.terminated,
        discount: SOCCER_DISCOUNT ** items.length,
      });
      this.pending.shift();
    }
    return ready;
  }
}
export const soccerTdTarget = (
  reward: number,
  nextMax: number,
  terminated: boolean,
  discount = SOCCER_DISCOUNT,
) => reward + (terminated ? 0 : discount * nextMax);
export interface SoccerDecision {
  action: number;
  greedyAction: number;
  exploring: boolean;
  values: number[];
}
export class SoccerDqn {
  readonly random: () => number;
  readonly online: SoccerNetwork;
  readonly target: SoccerNetwork;
  private replay: ReplayExperience[] = [];
  private returns = new SoccerNStepBuffer();
  private cursor = 0;
  private updates = 0;
  constructor(seed: number) {
    this.random = createSoccerRandom(seed);
    this.online = new SoccerNetwork(this.random, 0.0005);
    this.target = this.online.clone();
  }

  get replaySize() {
    return this.replay.length;
  }

  exploration(step: number) {
    return Math.max(0.05, 1 - (step / 12_000) * 0.95);
  }

  chooseAction(state: number[], epsilon: number) {
    return this.decide(state, epsilon).action;
  }

  decide(state: number[], epsilon: number): SoccerDecision {
    const values = this.online.predict(state);
    const greedyAction = values.indexOf(Math.max(...values));
    const exploring = epsilon > 0 && this.random() < epsilon;
    const action = exploring
      ? Math.floor(this.random() * OUTPUTS)
      : greedyAction;
    return { action, greedyAction, exploring, values };
  }

  remember(experience: Experience) {
    for (const item of this.returns.push(experience)) {
      this.replay[this.cursor] = item;
      this.cursor = (this.cursor + 1) % 20_000;
    }
  }

  syncTarget() {
    this.target.weights.set(this.online.weights);
  }

  learn() {
    if (this.replay.length < 512) return;
    const gradient = new Float64Array(PARAMETERS);
    let stored: ReplayExperience;
    for (let b = 0; b < 32; b++) {
      // Each of 16 draws contributes both orientations to the 32-item batch.
      if (b % 2 === 0)
        stored = this.replay[Math.floor(this.random() * this.replay.length)]!;
      const item =
        b % 2 === 0
          ? stored!
          : {
              ...stored!,
              state: mirrorSoccerObservation(stored!.state),
              action: mirrorSoccerAction(stored!.action),
              next: mirrorSoccerObservation(stored!.next),
            };
      const nextValues = this.online.predict(item.next);
      const nextAction = nextValues.indexOf(Math.max(...nextValues));
      const target = soccerTdTarget(
        item.reward,
        this.target.predict(item.next)[nextAction]!,
        item.terminated,
        item.discount,
      );
      const sample = this.online.lossGradient(item.state, item.action, target);
      for (let i = 0; i < PARAMETERS; i++)
        gradient[i] = gradient[i]! + sample.gradient[i]! / 32;
    }
    this.online.applyGradient(gradient);
    this.updates++;
    if (this.updates % 500 === 0) this.syncTarget();
  }
}
