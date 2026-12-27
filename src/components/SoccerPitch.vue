<template>
  <svg
    :aria-label="$t('tools.ai-soccer.pitchAlt')"
    class="soccer-pitch"
    data-testid="soccer-pitch"
    role="img"
    viewBox="-6 -6 118 76"
  >
    <defs>
      <pattern
        id="soccer-net"
        height="2"
        patternUnits="userSpaceOnUse"
        width="2"
      >
        <path d="M2 0H0V2" fill="none" stroke="#c7dad1" stroke-width=".18" />
      </pattern>

      <marker
        id="soccer-velocity"
        markerHeight="3"
        markerWidth="3"
        orient="auto"
        refX="2"
        refY="1.5"
      >
        <path d="M0 0L3 1.5L0 3" fill="#ffd884" />
      </marker>
    </defs>

    <rect fill="#17634e" height="76" rx="3" width="118" x="-6" y="-6" />
    <rect fill="#267b5b" height="64" width="100" />

    <rect
      v-for="stripe in [0, 2, 4, 6, 8]"
      :key="stripe"
      fill="#fff"
      height="64"
      opacity=".035"
      width="10"
      :x="stripe * 10"
    />

    <g fill="none" stroke="#d0e9d7" stroke-width=".35">
      <path d="M100 22V.3H.3V63.7H100V42M50 0V64" />
      <circle cx="50" cy="32" r="9" />
      <path d="M100 14H84V50H100M100 25H94V39H100" />

      <rect
        fill="url(#soccer-net)"
        height="20"
        rx=".4"
        width="6"
        x="100"
        y="22"
      />
    </g>

    <circle cx="50" cy="32" fill="#d0e9d7" r=".65" />
    <circle cx="89" cy="32" fill="#d0e9d7" r=".5" />

    <g fill="#fff">
      <circle cx="100" cy="22" r=".65" />
      <circle cx="100" cy="42" r=".65" />
    </g>

    <polyline
      v-if="!reducedMotion"
      fill="none"
      :points="trail.map((p) => `${p.x},${p.y}`).join(' ')"
      stroke="#f5cb73"
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-opacity=".45"
      stroke-width=".6"
    />

    <polyline
      v-if="!reducedMotion"
      data-testid="soccer-ball-trail"
      fill="none"
      :points="
        motion.frames
          .map((frame) => `${frame.world.ball.x},${frame.world.ball.y}`)
          .join(' ')
      "
      stroke="#ffffff"
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-opacity=".6"
      stroke-width=".7"
    />

    <g v-if="!reducedMotion" fill="none" stroke="#fff3cf" stroke-width=".7">
      <circle
        v-for="contact in flashes"
        :key="contact.sequence"
        :cx="contact.x"
        :cy="contact.y"
        data-testid="soccer-contact"
        r="2.5"
      />
    </g>

    <line
      v-if="
        !reducedMotion &&
        Math.hypot(renderWorld.agent.vx, renderWorld.agent.vy) > 2
      "
      marker-end="url(#soccer-velocity)"
      stroke="#ffd884"
      stroke-width=".55"
      :x1="renderWorld.agent.x"
      :x2="renderWorld.agent.x + renderWorld.agent.vx * 0.5"
      :y1="renderWorld.agent.y"
      :y2="renderWorld.agent.y + renderWorld.agent.vy * 0.5"
    />

    <circle
      :cx="renderWorld.agent.x + 0.4"
      :cy="renderWorld.agent.y + 0.6"
      fill="#0b3c33"
      opacity=".4"
      r="3.2"
    />

    <circle
      :cx="renderWorld.agent.x"
      :cy="renderWorld.agent.y"
      fill="#ffce73"
      r="3"
      stroke="#fff3cf"
      stroke-width=".45"
    />

    <g
      data-testid="soccer-agent-heading"
      :transform="`translate(${renderWorld.agent.x} ${renderWorld.agent.y}) rotate(${(renderWorld.agent.heading * 180) / Math.PI})`"
    >
      <path
        d="M5.1 0 2.7-1.35 2.7 1.35Z"
        fill="#ffce73"
        stroke="#fff3cf"
        stroke-width=".25"
      />
    </g>

    <svg
      aria-hidden="true"
      data-testid="soccer-agent-icon"
      height="4.4"
      viewBox="0 0 24 24"
      width="4.4"
      :x="renderWorld.agent.x - 2.2"
      :y="renderWorld.agent.y - 2.2"
    >
      <path :d="mdiRobotHappyOutline" fill="#544023" />
    </svg>

    <circle
      :cx="renderWorld.ball.x + 0.2"
      :cy="renderWorld.ball.y + 0.3"
      fill="#0b3c33"
      opacity=".5"
      r="1.7"
    />

    <circle
      :cx="renderWorld.ball.x"
      :cy="renderWorld.ball.y"
      fill="#fff"
      r="1.6"
      stroke="#d6e1dc"
      stroke-width=".2"
    />

    <path
      :d="`M${renderWorld.ball.x} ${renderWorld.ball.y - 0.75}l.71 .52-.27 .84h-.88l-.27-.84Z`"
      fill="#243f38"
    />
  </svg>
</template>
<script lang="ts" setup>
import type {
  SoccerCollision,
  SoccerPoint,
  SoccerWorld,
} from "@/features/aiSoccer/physics";
import type { SoccerFrame } from "@/features/aiSoccer/recording";
import type { DeepReadonly } from "vue";
import { mdiRobotHappyOutline } from "@mdi/js";
import { createSoccerWorld } from "@/features/aiSoccer/physics";
const props = defineProps<{
  world: SoccerWorld;
  reducedMotion: boolean;
  mode: string;
  runId: number;
  episodeId: number;
  motion: DeepReadonly<{
    frames: SoccerFrame[];
    collisions: SoccerCollision[];
  }>;
}>();
const trail = ref<SoccerPoint[]>([]);
const still = createSoccerWorld();
const renderWorld = computed(() => (props.reducedMotion ? still : props.world));
watch(
  () => props.world,
  (world, previous) => {
    if (props.reducedMotion) {
      trail.value = [];
      return;
    }
    if (previous && world.ticks <= previous.ticks) trail.value = [];
    trail.value = [
      ...trail.value.slice(-39),
      { x: world.agent.x, y: world.agent.y },
    ];
  },
);
const flashes = ref<SoccerCollision[]>([]);
let latestCollision = 0;
const flashTimers = new Set<ReturnType<typeof setTimeout>>();
const clearFlashes = () => {
  for (const timer of flashTimers) clearTimeout(timer);
  flashTimers.clear();
  flashes.value = [];
};
watch(
  () => [props.runId, props.episodeId, props.mode] as const,
  ([runId, , mode], [previousRunId, , previousMode]) => {
    trail.value = [];
    const restoring =
      runId === previousRunId &&
      mode !== previousMode &&
      (mode === "training" || previousMode === "replay");
    latestCollision = restoring
      ? Math.max(0, ...props.motion.collisions.map((event) => event.sequence))
      : 0;
    clearFlashes();
  },
);
watch(
  () => props.reducedMotion,
  () => {
    trail.value = [];
    clearFlashes();
    latestCollision = Math.max(
      latestCollision,
      ...props.motion.collisions.map((event) => event.sequence),
    );
  },
);
watch(
  () => props.motion.collisions,
  (events) => {
    for (const event of events) {
      if (event.sequence <= latestCollision) continue;
      latestCollision = event.sequence;
      if (props.reducedMotion) continue;
      const contact = { ...event };
      flashes.value.push(contact);
      const timer = setTimeout(() => {
        flashes.value = flashes.value.filter(
          (flash) => flash.sequence !== contact.sequence,
        );
        flashTimers.delete(timer);
      }, 150);
      flashTimers.add(timer);
    }
  },
);
onScopeDispose(clearFlashes);
</script>
<style scoped>
.soccer-pitch {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 14px;
}
</style>
