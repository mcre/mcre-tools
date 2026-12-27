import type { SoccerCollision, SoccerWorld } from "./physics";
import type { SoccerActionRecord } from "./training";
import { stepSoccer } from "./physics";

export interface SoccerFrame {
  world: SoccerWorld;
  decision: SoccerActionRecord | null;
}
export interface SoccerClip {
  frames: SoccerFrame[];
  collisions: SoccerCollision[];
  duration: number;
}
export interface SoccerVisual {
  frames: SoccerFrame[];
  collisions: SoccerCollision[];
}
const copyWorld = (world: SoccerWorld): SoccerWorld => ({
  ...world,
  agent: { ...world.agent },
  ball: { ...world.ball },
});
const copyDecision = (decision: SoccerActionRecord): SoccerActionRecord => ({
  ...decision,
  values: [...decision.values],
  observation: [...decision.observation],
});
export const soccerClipVisual = (
  clip: Pick<SoccerClip, "frames" | "collisions">,
  tick: number,
): SoccerVisual => ({
  frames: clip.frames
    .filter((f) => f.world.ticks >= tick - 96 && f.world.ticks <= tick)
    .map((f) => ({
      world: copyWorld(f.world),
      decision: f.decision ? copyDecision(f.decision) : null,
    })),
  collisions: clip.collisions
    .filter((c) => c.tick >= tick - 96 && c.tick <= tick)
    .map((c) => ({ ...c })),
});

/** A single episode: at most 361 display frames, no random numbers or inference. */
export class SoccerRecorder {
  readonly frames: SoccerFrame[];
  readonly collisions: SoccerCollision[] = [];
  private decision: SoccerActionRecord | null = null;
  constructor(world: SoccerWorld) {
    this.frames = [{ world: copyWorld(world), decision: null }];
  }

  get lastDecision() {
    return this.decision ? copyDecision(this.decision) : null;
  }

  step(world: SoccerWorld, decision: SoccerActionRecord) {
    const record = copyDecision(decision);
    const result = stepSoccer(world, record.action, (current, collision) => {
      if (collision) this.collisions.push({ ...collision });
      if (current.ticks % 4 === 0 || current.outcome) {
        this.frames.push({ world: copyWorld(current), decision: record });
      }
    });
    record.reward = result.reward;
    this.decision = record;
    return result;
  }

  clip(): SoccerClip {
    return {
      frames: this.frames.map((f) => ({
        world: copyWorld(f.world),
        decision: f.decision ? copyDecision(f.decision) : null,
      })),
      collisions: this.collisions.map((c) => ({ ...c })),
      duration: this.frames.at(-1)!.world.ticks / 120,
    };
  }

  visual(tick = this.frames.at(-1)!.world.ticks) {
    return soccerClipVisual(this, tick);
  }
}
