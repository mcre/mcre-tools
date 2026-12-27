import type { SoccerNetwork } from "./dqn";
import type { SoccerLayout, SoccerWorld } from "./physics";
import type { SoccerClip, SoccerFrame, SoccerVisual } from "./recording";
import type { SoccerActionRecord, SoccerEpisode } from "./training";
import {
  AI_SOCCER_TEST_LAYOUTS,
  createSoccerWorld,
  observeSoccer,
  SOCCER_BASIC_LAYOUT,
} from "./physics";
import { soccerClipVisual, SoccerRecorder } from "./recording";
import {
  evaluateSoccerPolicy,
  SOCCER_TRAINING_LIMIT,
  SoccerTraining,
} from "./training";

export type SoccerReplaySource = "learned" | "last-goal";
export type SoccerCommand =
  | { id: number; type: "reset"; seed: number }
  | { id: number; type: "start" | "pause" | "return-training" | "end-replay" }
  | { id: number; type: "speed"; speed: number }
  | { id: number; type: "replay"; source: SoccerReplaySource; instant: boolean }
  | {
      id: number;
      type: "evaluate";
      scope: "basic" | "application";
      instant: boolean;
    };
export interface SoccerTestResult {
  index: number;
  total: number;
  before: number;
  after: number;
  complete: boolean;
}
export interface SoccerReplayState {
  availableLearned: boolean;
  availableLastGoal: boolean;
  source: SoccerReplaySource | null;
  position: number;
  duration: number;
}
export interface SoccerSnapshot {
  id: number;
  runId: number;
  episodeId: number;
  running: boolean;
  checking: boolean;
  mode: "training" | "basic" | "application" | "replay";
  speed: number;
  steps: number;
  episodes: number;
  exploration: number;
  contacts: number;
  bestAt: number | null;
  firstSuccessAt: number | null;
  world: SoccerWorld;
  history: SoccerEpisode[];
  test: SoccerTestResult | null;
  decision: SoccerActionRecord | null;
  replay: SoccerReplayState;
  visual: SoccerVisual;
}
export type SoccerMessage =
  | { type: "snapshot"; snapshot: SoccerSnapshot }
  | { type: "error"; id: number };

/** Pure, clock-driven session; browser and deterministic tests share this code. */
export class SoccerSession {
  readonly training: SoccerTraining;
  private running = false;
  private mode: SoccerSnapshot["mode"] = "training";
  private speed = 4;
  private credit = 0;
  private episodeId = 0;
  private trainingEpisodeId = 0;
  private evaluationWorld = createSoccerWorld();
  private evaluationRecorder = new SoccerRecorder(this.evaluationWorld);
  private evaluationPolicy: SoccerNetwork | null = null;
  private evaluationLayouts: SoccerLayout[] = [];
  private result: SoccerTestResult | null = null;
  private instant = false;
  private replayClip: SoccerClip | null = null;
  private replaySource: SoccerReplaySource | null = null;
  private replayElapsed = 0;
  private replayDuration = 0;
  private returnMode: Exclude<SoccerSnapshot["mode"], "replay"> = "training";

  constructor(
    seed: number,
    readonly runId = 0,
  ) {
    this.training = new SoccerTraining(seed);
  }

  get isRunning() {
    return this.running;
  }

  command(command: Exclude<SoccerCommand, { type: "reset" }>) {
    if (command.type === "pause") this.running = false;
    if (command.type === "speed") {
      if (![1, 2, 4, 8].includes(command.speed))
        throw new RangeError("Unknown soccer speed");
      this.speed = command.speed;
    }
    if (command.type === "start") {
      this.running =
        this.mode === "training"
          ? this.training.steps < SOCCER_TRAINING_LIMIT ||
            this.training.checkPending
          : this.mode === "replay"
            ? this.replayClip !== null
            : this.result !== null && !this.result.complete;
    }
    if (command.type === "return-training") {
      this.replayClip = null;
      this.replaySource = null;
      this.mode = "training";
      this.result = null;
      this.running = false;
      this.episodeId++;
    }
    if (command.type === "end-replay") this.finishReplay();
    if (command.type === "replay") {
      if (
        this.mode === "replay" ||
        (this.mode !== "training" && !this.result?.complete)
      )
        return;
      const clip =
        command.source === "learned"
          ? this.training.learnedClip
          : this.training.lastGoalClip;
      if (!clip || clip.frames.length === 0) return;
      this.returnMode = this.mode;
      this.replayClip = structuredClone(clip);
      this.replaySource = command.source;
      this.replayElapsed = 0;
      this.replayDuration = clip.duration;
      this.mode = "replay";
      this.running = true;
      this.episodeId++;
      if (command.instant) {
        this.replayElapsed = clip.duration;
        this.finishReplay();
      }
    }
    if (command.type === "evaluate") {
      if (this.mode === "replay") return;
      this.mode = command.scope;
      this.instant = command.instant;
      this.evaluationLayouts =
        command.scope === "basic"
          ? [SOCCER_BASIC_LAYOUT]
          : AI_SOCCER_TEST_LAYOUTS;
      this.result = {
        index: 0,
        total: this.evaluationLayouts.length,
        before: this.evaluationLayouts.filter(
          (layout) => evaluateSoccerPolicy(this.training.initial, layout).goal,
        ).length,
        after: 0,
        complete: false,
      };
      this.evaluationPolicy = this.training.policy.clone();
      this.evaluationWorld = createSoccerWorld(this.evaluationLayouts[0]);
      this.evaluationRecorder = new SoccerRecorder(this.evaluationWorld);
      this.running = true;
      this.episodeId++;
    }
    this.credit = 0;
  }

  advanceTime(milliseconds: number) {
    if (!this.running) return;
    if (this.mode === "replay") {
      this.replayElapsed += Math.max(0, milliseconds) / 1000;
      // Keep the terminal goal frame visible before restoring the suspended mode.
      if (this.replayElapsed + 1e-8 >= this.replayDuration + 0.6)
        this.finishReplay();
      return;
    }
    if (this.mode === "training" && this.training.checkPending) {
      this.training.advanceCheck(8);
      if (
        !this.training.checkPending &&
        this.training.steps >= SOCCER_TRAINING_LIMIT
      ) {
        this.running = false;
        this.credit = 0;
      }
      // Checks suspend the visible simulation, including the call that finishes them.
      return;
    }
    this.credit +=
      this.mode !== "training" && this.instant
        ? 64
        : (Math.max(0, milliseconds) / 100) *
          (this.mode === "training" ? this.speed : 1);
    // Training checks yield after eight actions; visible work is also bounded.
    const count = Math.min(64, Math.floor(this.credit + 1e-8));
    for (let i = 0; i < count && this.running; i++) {
      this.credit--;
      if (this.mode === "training") {
        this.training.advance();
        if (this.training.episodeId !== this.trainingEpisodeId) {
          this.trainingEpisodeId = this.training.episodeId;
          this.episodeId++;
        }
        if (this.training.checkPending) break;
        if (this.training.steps >= SOCCER_TRAINING_LIMIT) this.running = false;
      } else this.advanceEvaluation();
    }
  }

  snapshot(id: number): SoccerSnapshot {
    const frame = this.mode === "replay" ? this.replayFrame() : null;
    const world =
      frame?.world ??
      (this.mode === "training" ? this.training.world : this.evaluationWorld);
    const decision = frame
      ? frame.decision
      : this.mode === "training"
        ? this.training.lastDecision
        : this.evaluationRecorder.lastDecision;
    return {
      id,
      runId: this.runId,
      episodeId: this.episodeId,
      running: this.running,
      checking: this.mode === "training" && this.training.checkPending,
      mode: this.mode,
      speed: this.speed,
      steps: this.training.steps,
      episodes: this.training.episodes,
      exploration:
        this.mode === "training"
          ? this.training.dqn.exploration(this.training.steps)
          : 0,
      contacts: this.training.totalContacts,
      bestAt: this.training.bestAt,
      firstSuccessAt: this.training.firstSuccessAt,
      world: structuredClone(world),
      history: this.training.history.map((episode) => ({ ...episode })),
      test: this.result ? { ...this.result } : null,
      decision: decision ? structuredClone(decision) : null,
      replay: {
        availableLearned: this.training.learnedClip !== null,
        availableLastGoal: this.training.lastGoalClip !== null,
        source: this.replaySource,
        position: Math.min(this.replayElapsed, this.replayDuration),
        duration: this.replayDuration,
      },
      visual:
        this.mode === "replay"
          ? soccerClipVisual(this.replayClip!, world.ticks)
          : this.mode === "training"
            ? this.training.currentRecorder.visual()
            : this.evaluationRecorder.visual(),
    };
  }

  private finishReplay() {
    if (this.mode !== "replay") return;
    this.mode = this.returnMode;
    this.replayElapsed = Math.min(this.replayElapsed, this.replayDuration);
    this.replayClip = null;
    this.replaySource = null;
    this.running = false;
    this.credit = 0;
    this.episodeId++;
  }

  private advanceEvaluation() {
    const observation = observeSoccer(this.evaluationWorld);
    const values = this.evaluationPolicy!.predict(observation);
    const action = values.indexOf(Math.max(...values));
    this.evaluationRecorder.step(this.evaluationWorld, {
      values,
      observation,
      action,
      greedyAction: action,
      exploring: false,
      reward: 0,
    });
    if (!this.evaluationWorld.outcome) return;
    const result = this.result!;
    if (this.evaluationWorld.outcome === "goal") {
      result.after++;
      this.training.lastGoalClip = this.evaluationRecorder.clip();
    }
    result.index++;
    if (result.index === result.total) {
      result.complete = true;
      this.running = false;
    } else {
      this.evaluationWorld = createSoccerWorld(
        this.evaluationLayouts[result.index],
      );
      this.evaluationRecorder = new SoccerRecorder(this.evaluationWorld);
      this.episodeId++;
    }
  }

  private replayFrame(): SoccerFrame {
    const tick = Math.min(this.replayElapsed, this.replayDuration) * 120;
    return (
      this.replayClip!.frames.findLast(
        (frame) => frame.world.ticks <= tick + 1e-8,
      ) ?? this.replayClip!.frames[0]!
    );
  }
}

export const initialSoccerSnapshot = (): SoccerSnapshot => ({
  id: 0,
  runId: 0,
  episodeId: 0,
  running: false,
  checking: false,
  mode: "training",
  speed: 4,
  steps: 0,
  episodes: 0,
  exploration: 1,
  contacts: 0,
  bestAt: null,
  firstSuccessAt: null,
  world: createSoccerWorld(),
  history: [],
  test: null,
  decision: null,
  replay: {
    availableLearned: false,
    availableLastGoal: false,
    source: null,
    position: 0,
    duration: 0,
  },
  visual: { frames: [], collisions: [] },
});
