import type { SoccerDecision, SoccerNetwork } from "./dqn";
import type { SoccerLayout, SoccerWorld } from "./physics";
import type { SoccerClip } from "./recording";
import type { SoccerValidationScore } from "./validation";
import { createSoccerTrainingLayout } from "./curriculum";
import { SoccerDqn } from "./dqn";
import { createSoccerWorld, observeSoccer, stepSoccer } from "./physics";
import { SoccerRecorder } from "./recording";
import {
  isBetterSoccerCheckpoint,
  SOCCER_VALIDATION_LAYOUTS,
} from "./validation";
export const SOCCER_TRAINING_LIMIT = 24_000;
export interface SoccerActionRecord extends SoccerDecision {
  observation: number[];
  reward: number;
}
export interface SoccerEpisode {
  episode: number;
  goal: boolean;
  contacts: number;
  steps: number;
}
export const evaluateSoccerPolicy = (
  policy: SoccerNetwork,
  layout?: SoccerLayout,
) => {
  const world = createSoccerWorld(layout);
  while (!world.outcome) {
    const values = policy.predict(observeSoccer(world));
    stepSoccer(world, values.indexOf(Math.max(...values)));
  }
  return { goal: world.outcome === "goal", world };
};
interface SoccerCheckpoint {
  policy: SoccerNetwork;
  world: SoccerWorld;
  recorder: SoccerRecorder;
  basicClip: SoccerClip | null;
  index: number;
  score: SoccerValidationScore;
}
export class SoccerTraining {
  readonly dqn: SoccerDqn;
  readonly initial: SoccerNetwork;
  bestAt: number | null = null;
  firstSuccessAt: number | null = null;
  learnedClip: SoccerClip | null = null;
  lastGoalClip: SoccerClip | null = null;
  lastDecision: SoccerActionRecord | null = null;
  world: SoccerWorld;
  currentRecorder: SoccerRecorder;
  episodeId = 0;
  steps = 0;
  episodes = 0;
  totalContacts = 0;
  history: SoccerEpisode[] = [];
  private best: SoccerNetwork | null = null;
  private bestScore: SoccerValidationScore | null = null;
  private checkpoint: SoccerCheckpoint | null = null;

  constructor(private readonly seed: number) {
    this.dqn = new SoccerDqn(seed);
    this.initial = this.dqn.online.clone();
    this.world = createSoccerWorld(createSoccerTrainingLayout(seed, 0, 0));
    this.currentRecorder = new SoccerRecorder(this.world);
  }

  get policy() {
    return this.best ?? this.dqn.online;
  }

  get checkPending() {
    return this.checkpoint !== null;
  }

  /** A frozen checkpoint uses no training random numbers, replay entries or updates. */
  advanceCheck(maxActions = 8) {
    const limit = Math.min(64, Math.max(0, Math.floor(maxActions)));
    for (let i = 0; i < limit && this.checkpoint; i++) {
      const check = this.checkpoint;
      const observation = observeSoccer(check.world);
      const values = check.policy.predict(observation);
      const action = values.indexOf(Math.max(...values));
      if (check.index === 0) {
        check.recorder.step(check.world, {
          values,
          action,
          greedyAction: action,
          exploring: false,
          observation,
          reward: 0,
        });
      } else stepSoccer(check.world, action);
      if (!check.world.outcome) continue;
      const goal = check.world.outcome === "goal";
      if (check.index === 0) {
        check.score.basicGoal = goal;
        check.score.basicTicks = check.world.ticks;
        if (!goal) {
          this.finishCheck();
          continue;
        }
        this.firstSuccessAt ??= this.steps;
        check.basicClip = check.recorder.clip();
      } else if (goal) {
        check.score.goals++;
        check.score.ticks += check.world.ticks;
      }
      if (check.index === SOCCER_VALIDATION_LAYOUTS.length) {
        if (isBetterSoccerCheckpoint(check.score, this.bestScore)) {
          this.best = check.policy;
          this.bestScore = { ...check.score };
          this.bestAt = this.steps;
          this.learnedClip = check.basicClip;
        }
        this.finishCheck();
      } else {
        check.world = createSoccerWorld(SOCCER_VALIDATION_LAYOUTS[check.index]);
        check.index++;
      }
    }
  }

  advance() {
    if (this.checkPending) {
      this.advanceCheck();
      return;
    }
    if (this.steps >= SOCCER_TRAINING_LIMIT) return;
    if (this.world.outcome) {
      this.episodeId++;
      this.world = createSoccerWorld(
        createSoccerTrainingLayout(this.seed, this.episodeId, this.steps),
      );
      this.currentRecorder = new SoccerRecorder(this.world);
    }
    const state = observeSoccer(this.world);
    const decision = this.dqn.decide(state, this.dqn.exploration(this.steps));
    const { action } = decision;
    const previousContacts = this.world.contacts;
    const result = this.currentRecorder.step(this.world, {
      ...decision,
      observation: [...state],
      reward: 0,
    });
    this.lastDecision = this.currentRecorder.lastDecision;
    this.dqn.remember({
      state,
      action,
      reward: result.reward,
      next: observeSoccer(this.world),
      terminated: result.terminated,
      truncated: result.truncated || this.steps + 1 === SOCCER_TRAINING_LIMIT,
    });
    this.totalContacts += this.world.contacts - previousContacts;
    this.steps++;
    this.dqn.learn();
    // Final application layouts are deliberately absent from checkpoint selection.
    if (this.steps % 500 === 0) {
      const world = createSoccerWorld();
      this.checkpoint = {
        policy: this.dqn.online.clone(),
        world,
        recorder: new SoccerRecorder(world),
        basicClip: null,
        index: 0,
        score: { basicGoal: false, goals: 0, ticks: 0, basicTicks: 0 },
      };
    }
    if (this.world.outcome) {
      if (this.world.outcome === "goal")
        this.lastGoalClip = this.currentRecorder.clip();
      this.episodes++;
      this.history.push({
        episode: this.episodes,
        goal: this.world.outcome === "goal",
        contacts: this.world.contacts,
        steps: Math.ceil(this.world.ticks / 12),
      });
      if (this.history.length > 200) this.history.shift();
    }
  }

  private finishCheck() {
    this.checkpoint = null;
    if (this.steps === SOCCER_TRAINING_LIMIT && this.best)
      this.dqn.online.weights.set(this.best.weights);
  }
}
