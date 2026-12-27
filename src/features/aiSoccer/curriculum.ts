import type { SoccerLayout } from "./physics";
import { createSoccerRandom } from "./dqn";
import { SOCCER_BASIC_LAYOUT } from "./physics";

/** A separate, episode-local random stream keeps practice independent of UI timing. */
export const createSoccerTrainingLayout = (
  seed: number,
  episode: number,
  steps: number,
): SoccerLayout => {
  const stage = steps < 3000 ? 0 : steps < 6000 ? 1 : 2;
  if (stage > 0 && episode % 2 === 0)
    return structuredClone(SOCCER_BASIC_LAYOUT);
  const random = createSoccerRandom(
    (seed ^ Math.imul(episode + 1, 0x9e_37_79_b9) ^ 0xa5_11_e9_b3) >>> 0,
  );
  const between = (low: number, high: number) => low + random() * (high - low);
  const ball = {
    x: stage === 0 ? between(60, 72) : between(48, 68),
    y: stage === 0 ? between(27, 37) : between(24, 40),
  };
  const distance =
    stage === 0 ? between(8, 14) : between(18, stage === 1 ? 28 : 30);
  const lateral = between(-1, 1) * [2, 5, 12][stage]!;
  const goalDistance = Math.hypot(100 - ball.x, 32 - ball.y);
  const ux = (100 - ball.x) / goalDistance;
  const uy = (32 - ball.y) / goalDistance;
  const x = ball.x - distance * ux - lateral * uy;
  const y = ball.y - distance * uy + lateral * ux;
  const heading =
    Math.atan2(ball.y - y, ball.x - x) +
    between(-1, 1) * [Math.PI / 6, Math.PI / 3, (2 * Math.PI) / 3][stage]!;
  return {
    agent: { x, y, heading: Math.atan2(Math.sin(heading), Math.cos(heading)) },
    ball,
  };
};
