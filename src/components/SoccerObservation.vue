<template>
  <div class="soccer-observation" data-testid="soccer-observation">
    <svg
      :aria-label="$t(`${key}.observationAlt`)"
      role="img"
      viewBox="-132 -142 264 274"
    >
      <g class="soccer-observation__grid" fill="none">
        <circle r="50" />
        <circle r="100" />
        <path d="M-110 0H110M0-110V110" />
      </g>

      <text class="soccer-observation__front" text-anchor="middle" y="-122">
        {{ $t(`${key}.front`) }}
      </text>

      <g v-if="observation" class="soccer-observation__walls">
        <line
          v-for="(wall, index) in walls"
          :key="index"
          x1="0"
          :x2="wall.x"
          y1="0"
          :y2="wall.y"
        />

        <circle
          v-for="(wall, index) in walls"
          :key="`end-${index}`"
          :cx="wall.x"
          :cy="wall.y"
          r="3"
        />
      </g>

      <g v-if="observation">
        <g
          data-testid="soccer-observed-goal"
          :transform="`translate(${observation[3]! * 100} ${-observation[2]! * 100})`"
        >
          <rect
            class="soccer-observation__goal"
            height="12"
            rx="2"
            width="12"
            x="-6"
            y="-6"
          />
        </g>

        <g
          :data-forward="observation[0]"
          :data-right="observation[1]"
          data-testid="soccer-observed-ball"
          :transform="`translate(${observation[1]! * 100} ${-observation[0]! * 100})`"
        >
          <circle class="soccer-observation__ball" r="6" />
        </g>
      </g>

      <circle class="soccer-observation__robot" r="7" />
      <path class="soccer-observation__robot" d="M0-14-4-8H4Z" />
    </svg>

    <div class="soccer-observation__legend">
      <span
        ><i class="soccer-observation__ball" />{{
          $t("tools.ai-soccer.ball")
        }}</span
      >

      <span><i class="soccer-observation__goal" />{{ $t(`${key}.goal`) }}</span>

      <span
        ><i class="soccer-observation__wall-dot" />{{
          $t(`${key}.walls`)
        }}</span
      >
    </div>

    <p v-if="!observation" class="soccer-inspector__note">
      {{ $t(`${key}.beforeObservation`) }}
    </p>
  </div>
</template>
<script lang="ts" setup>
const props = defineProps<{ observation?: readonly number[] }>();
const key = "tools.ai-soccer.inspector";
const walls = computed(() => {
  const o = props.observation;
  return o
    ? [
        { x: 0, y: -o[8]! * 100 },
        { x: o[9]! * 100, y: 0 },
        { x: 0, y: o[10]! * 100 },
        { x: -o[11]! * 100, y: 0 },
      ]
    : [];
});
</script>
<style scoped>
.soccer-observation {
  max-width: 280px;
  margin-inline: auto;
  width: 100%;
}
.soccer-observation svg {
  display: block;
  width: 100%;
}
.soccer-observation__grid {
  stroke: rgba(var(--v-theme-on-surface), 0.12);
  stroke-width: 1;
}
.soccer-observation__front {
  fill: rgb(var(--v-theme-on-surface));
  font-size: 14px;
}
.soccer-observation__walls {
  stroke: rgba(var(--v-theme-on-surface), 0.5);
  stroke-width: 2;
  fill: rgb(var(--v-theme-on-surface));
}
.soccer-observation__robot {
  fill: #ffce73;
  stroke: #735c2d;
  stroke-width: 1;
}
.soccer-observation__ball {
  fill: rgb(var(--v-theme-surface));
  background: rgb(var(--v-theme-surface));
  stroke: rgb(var(--v-theme-on-surface));
  stroke-width: 2;
  border: 1px solid rgb(var(--v-theme-on-surface));
  border-radius: 50%;
}
.soccer-observation__goal {
  fill: rgb(var(--v-theme-primary));
  background: rgb(var(--v-theme-primary));
  border-radius: 2px;
}
.soccer-observation__wall-dot {
  background: rgba(var(--v-theme-on-surface), 0.5);
  border-radius: 50%;
}
.soccer-observation__legend {
  display: flex;
  gap: 12px;
  justify-content: center;
  flex-wrap: wrap;
  font-size: 0.75rem;
}
.soccer-observation__legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.soccer-observation__legend i {
  width: 9px;
  height: 9px;
}
</style>
