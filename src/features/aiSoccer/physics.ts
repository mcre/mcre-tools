import { SOCCER_DISCOUNT } from "./constants";

export interface SoccerPoint {
  x: number;
  y: number;
}
export interface SoccerBody extends SoccerPoint {
  vx: number;
  vy: number;
}
export interface SoccerLayout {
  agent: SoccerPoint & { heading?: number };
  ball: SoccerPoint;
}
export interface SoccerWorld {
  agent: SoccerBody & { heading: number };
  ball: SoccerBody;
  ticks: number;
  contacts: number;
  outcome: "goal" | "timeout" | null;
}
export interface SoccerCollision extends SoccerPoint {
  sequence: number;
  tick: number;
}
export type SoccerPhysicsObserver = (
  world: SoccerWorld,
  collision: SoccerCollision | null,
) => void;
export const AI_SOCCER_FIELD = {
  width: 100,
  height: 64,
  goalTop: 22,
  goalBottom: 42,
} as const;
export const SOCCER_BASIC_LAYOUT: SoccerLayout = {
  agent: { x: 30, y: 32, heading: -Math.PI / 3 },
  ball: { x: 55, y: 32 },
};
export const AI_SOCCER_TEST_LAYOUTS: SoccerLayout[] = [
  { agent: { x: 25, y: 30, heading: Math.PI / 3 }, ball: { x: 55, y: 32 } },
  { agent: { x: 30, y: 38, heading: -Math.PI / 2 }, ball: { x: 60, y: 34 } },
  { agent: { x: 35, y: 26, heading: Math.PI / 4 }, ball: { x: 62, y: 28 } },
  { agent: { x: 20, y: 40, heading: -Math.PI / 4 }, ball: { x: 50, y: 35 } },
  { agent: { x: 35, y: 42, heading: Math.PI / 2 }, ball: { x: 62, y: 30 } },
  { agent: { x: 22, y: 20, heading: -Math.PI / 3 }, ball: { x: 54, y: 27 } },
  { agent: { x: 35, y: 48, heading: Math.PI / 3 }, ball: { x: 65, y: 38 } },
  { agent: { x: 18, y: 32, heading: Math.PI / 4 }, ball: { x: 48, y: 25 } },
  { agent: { x: 40, y: 20, heading: -Math.PI / 4 }, ball: { x: 68, y: 35 } },
  {
    agent: { x: 26, y: 46, heading: (-3 * Math.PI) / 4 },
    ball: { x: 58, y: 38 },
  },
];
// [forward thrust, clockwise turn], relative to the robot's own front.
const controls = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, -1],
  [0, 1],
] as const;
export const createSoccerWorld = (
  layout = SOCCER_BASIC_LAYOUT,
): SoccerWorld => ({
  agent: { ...layout.agent, heading: layout.agent.heading ?? 0, vx: 0, vy: 0 },
  ball: { ...layout.ball, vx: 0, vy: 0 },
  ticks: 0,
  contacts: 0,
  outcome: null,
});
const boundBody = (body: SoccerBody, radius: number, goal: boolean) => {
  if (body.y < radius) {
    body.y = radius;
    body.vy = Math.abs(body.vy) * 0.8;
  }
  if (body.y > 64 - radius) {
    body.y = 64 - radius;
    body.vy = -Math.abs(body.vy) * 0.8;
  }
  if (body.x < radius) {
    body.x = radius;
    body.vx = Math.abs(body.vx) * 0.8;
  }
  const inMouth = goal && body.y > 22 + radius && body.y < 42 - radius;
  if (body.x > 100 - radius && !inMouth) {
    body.x = 100 - radius;
    body.vx = -Math.abs(body.vx) * 0.8;
  }
};
/** One deterministic 1/120-second substep. Masses: agent=4, ball=1. */
export const tickSoccerPhysics = (
  world: SoccerWorld,
  thrust: number,
  turn: number,
  observer?: SoccerPhysicsObserver,
) => {
  if (world.outcome) return;
  const dt = 1 / 120;
  const { agent, ball } = world;
  let collision: SoccerCollision | null = null;
  agent.heading = Math.atan2(
    Math.sin(agent.heading + turn * 2.5 * dt),
    Math.cos(agent.heading + turn * 2.5 * dt),
  );
  const c = Math.cos(agent.heading);
  const s = Math.sin(agent.heading);
  const forward =
    (agent.vx * c + agent.vy * s + thrust * 60 * dt) * Math.exp(-1.8 * dt);
  // Wheel traction damps sideways slip more strongly than forward momentum.
  const sideways = (-agent.vx * s + agent.vy * c) * Math.exp(-8 * dt);
  agent.vx = forward * c - sideways * s;
  agent.vy = forward * s + sideways * c;
  const speed = Math.hypot(agent.vx, agent.vy);
  if (speed > 22) {
    agent.vx *= 22 / speed;
    agent.vy *= 22 / speed;
  }
  ball.vx *= Math.exp(-0.35 * dt);
  ball.vy *= Math.exp(-0.35 * dt);
  agent.x += agent.vx * dt;
  agent.y += agent.vy * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  boundBody(agent, 3, false);
  boundBody(ball, 1.6, true);
  let dx = ball.x - agent.x;
  let dy = ball.y - agent.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 4.6) {
    if (distance < 1e-8) {
      dx = 1;
      dy = 0;
    } else {
      dx /= distance;
      dy /= distance;
    }
    const overlap = 4.6 - distance + 1e-7;
    agent.x -= dx * overlap * 0.2;
    agent.y -= dy * overlap * 0.2;
    ball.x += dx * overlap * 0.8;
    ball.y += dy * overlap * 0.8;
    const normalSpeed = (ball.vx - agent.vx) * dx + (ball.vy - agent.vy) * dy;
    if (normalSpeed < 0) {
      const impulse = (-(1 + 0.85) * normalSpeed) / 1.25;
      agent.vx -= (impulse * dx) / 4;
      agent.vy -= (impulse * dy) / 4;
      ball.vx += impulse * dx;
      ball.vy += impulse * dy;
      world.contacts++;
      collision = {
        sequence: world.contacts,
        tick: world.ticks + 1,
        x: agent.x + dx * 3,
        y: agent.y + dy * 3,
      };
    }
    boundBody(agent, 3, false);
    boundBody(ball, 1.6, true);
  }
  world.ticks++;
  if (ball.x >= 101.6 && ball.y > 23.6 && ball.y < 40.4) world.outcome = "goal";
  else if (world.ticks >= 1440) world.outcome = "timeout";
  observer?.(world, collision);
};
/** Local forward/right vectors and four range sensors; no world coordinates or compass. */
export const observeSoccer = ({ agent: a, ball: b }: SoccerWorld): number[] => {
  const c = Math.cos(a.heading);
  const s = Math.sin(a.heading);
  const local = (x: number, y: number, scale: number) => [
    (x * c + y * s) / scale,
    (-x * s + y * c) / scale,
  ];
  const clearance = (dx: number, dy: number) => {
    const x = Math.abs(dx) < 1e-9 ? Infinity : ((dx > 0 ? 97 : 3) - a.x) / dx;
    const y = Math.abs(dy) < 1e-9 ? Infinity : ((dy > 0 ? 61 : 3) - a.y) / dy;
    return Math.max(0, Math.min(x, y)) / 100;
  };
  return [
    ...local(b.x - a.x, b.y - a.y, 100),
    ...local(100 - a.x, 32 - a.y, 100),
    ...local(a.vx, a.vy, 22),
    ...local(b.vx - a.vx, b.vy - a.vy, 40),
    clearance(c, s),
    clearance(-s, c),
    clearance(-c, -s),
    clearance(s, -c),
  ];
};
export const soccerPotential = ({ agent: a, ball: b }: SoccerWorld) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  const facing =
    (dx * Math.cos(a.heading) + dy * Math.sin(a.heading)) /
    Math.max(distance, 1e-8);
  return (
    -0.02 * distance - 0.05 * Math.hypot(100 - b.x, 32 - b.y) + 0.25 * facing
  );
};
export const stepSoccer = (
  world: SoccerWorld,
  action: number,
  observer?: SoccerPhysicsObserver,
) => {
  if (world.outcome)
    return {
      reward: 0,
      terminated: world.outcome === "goal",
      truncated: world.outcome === "timeout",
    };
  const control = controls[action];
  if (!control) throw new RangeError("Unknown soccer action");
  const before = soccerPotential(world);
  for (let i = 0; i < 12; i++)
    tickSoccerPhysics(world, control[0], control[1], observer);
  const terminated = world.outcome === "goal";
  return {
    reward:
      (terminated ? 10 : 0) -
      0.01 +
      SOCCER_DISCOUNT * (terminated ? 0 : soccerPotential(world)) -
      before,
    terminated,
    truncated: world.outcome === "timeout",
  };
};
