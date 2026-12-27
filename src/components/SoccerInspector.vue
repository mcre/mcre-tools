<template>
  <section
    :aria-label="$t(`${key}.title`)"
    class="soccer-inspector"
    data-testid="soccer-inspector"
  >
    <header class="soccer-inspector__header">
      <h2>
        <v-icon aria-hidden="true" :icon="mdiRobotHappyOutline" size="18" />{{
          $t(`${key}.title`)
        }}
      </h2>

      <v-chip
        :color="decision?.exploring ? 'warning' : 'primary'"
        size="small"
        variant="tonal"
        >{{
          $t(
            `${key}.${!decision ? "waiting" : decision.exploring ? "exploring" : "usingValues"}`,
          )
        }}</v-chip
      >
    </header>

    <v-btn-toggle
      v-model="view"
      :aria-label="$t(`${key}.view`)"
      class="soccer-inspector__tabs"
      color="primary"
      mandatory
      variant="tonal"
    >
      <v-btn height="44" value="actions">{{ $t(`${key}.actionsTab`) }}</v-btn>

      <v-btn height="44" value="observation">{{
        $t(`${key}.observationTab`)
      }}</v-btn>
    </v-btn-toggle>

    <div
      class="soccer-inspector__body"
      :class="{ 'soccer-inspector__body--observation': view === 'observation' }"
    >
      <div v-if="view === 'actions'">
        <div
          :aria-label="$t(`${key}.values`)"
          class="soccer-inspector__compass"
        >
          <div
            v-for="cell in cells"
            :key="cell.action"
            :aria-label="$t(`${key}.directions.${cell.action}`)"
            class="soccer-inspector__cell"
            :class="{
              'soccer-inspector__cell--chosen':
                decision?.action === cell.action,
            }"
            :data-chosen="decision?.action === cell.action"
            :style="{
              '--action-shade': shade(cell.action),
              gridArea: cell.area,
            }"
            :title="$t(`${key}.directions.${cell.action}`)"
          >
            <span aria-hidden="true" class="soccer-inspector__arrow">{{
              cell.arrow
            }}</span>
          </div>
        </div>

        <p class="soccer-inspector__choice">
          {{
            decision
              ? $t(`${key}.directions.${decision.action}`)
              : $t(`${key}.beforeStart`)
          }}
        </p>
      </div>

      <soccer-observation v-else :observation="decision?.observation" />

      <dl class="soccer-inspector__readings">
        <div>
          <dt>{{ $t(`${key}.agentSpeed`) }}</dt>
          <dd>{{ agentSpeed.toFixed(1) }}</dd>
        </div>

        <div>
          <dt>{{ $t(`${key}.ballSpeed`) }}</dt>
          <dd>{{ ballSpeed.toFixed(1) }}</dd>
        </div>
      </dl>
    </div>

    <p class="soccer-inspector__note">
      {{ $t(`${key}.${view === "actions" ? "legend" : "observationNote"}`) }}
    </p>

    <details
      class="soccer-inspector__details"
      data-testid="soccer-learning-details"
    >
      <summary>
        <span>{{ $t(`${key}.details`) }}</span>
        <v-icon aria-hidden="true" :icon="mdiChevronDown" size="20" />
      </summary>

      <dl class="soccer-inspector__readings soccer-inspector__extra">
        <div>
          <dt>{{ $t(`${key}.distance`) }}</dt>
          <dd>{{ distance.toFixed(1) }}</dd>
        </div>

        <div>
          <dt>{{ $t(`${key}.reward`) }}</dt>

          <dd
            :class="{
              'soccer-inspector__reward--positive':
                decision && decision.reward > 0,
              'soccer-inspector__reward--negative':
                decision && decision.reward < 0,
            }"
          >
            {{ decision ? formatScore(decision.reward) : "—" }}
          </dd>
        </div>

        <div v-if="showExploration">
          <dt>{{ $t("tools.ai-soccer.exploration") }}</dt>
          <dd>{{ Math.round(exploration * 100) }}%</dd>
        </div>

        <div>
          <dt>{{ $t("tools.ai-soccer.actions") }}</dt>
          <dd data-testid="soccer-steps">{{ n(steps) }}</dd>
        </div>
      </dl>

      <table class="soccer-inspector__values">
        <caption>
          {{
            $t(`${key}.values`)
          }}
        </caption>

        <thead>
          <tr>
            <th scope="col">{{ $t(`${key}.action`) }}</th>
            <th scope="col">{{ $t(`${key}.value`) }}</th>
          </tr>
        </thead>

        <tbody>
          <tr v-for="cell in cells" :key="cell.action">
            <th scope="row">{{ $t(`${key}.directions.${cell.action}`) }}</th>

            <td data-testid="soccer-action-value">
              {{ valueLabel(cell.action) }}
            </td>
          </tr>
        </tbody>
      </table>

      <p class="soccer-inspector__note">{{ $t(`${key}.valueNote`) }}</p>
      <p class="soccer-inspector__note">{{ $t(`${key}.units`) }}</p>
    </details>
  </section>
</template>
<script lang="ts" setup>
import type { SoccerWorld } from "@/features/aiSoccer/physics";
import type { SoccerActionRecord } from "@/features/aiSoccer/training";
import type { DeepReadonly } from "vue";
import { mdiChevronDown, mdiRobotHappyOutline } from "@mdi/js";
import { useI18n } from "vue-i18n";
const props = defineProps<{
  world: SoccerWorld;
  decision: DeepReadonly<SoccerActionRecord> | null;
  steps: number;
  exploration: number;
  showExploration: boolean;
}>();
const { n } = useI18n();
const key = "tools.ai-soccer.inspector";
const view = ref<"actions" | "observation">("actions");
const cells = [
  { action: 1, arrow: "↑", area: "forward" },
  { action: 3, arrow: "↶", area: "left" },
  { action: 0, arrow: "·", area: "coast" },
  { action: 4, arrow: "↷", area: "right" },
  { action: 2, arrow: "↓", area: "reverse" },
];
const agentSpeed = computed(() =>
  Math.hypot(props.world.agent.vx, props.world.agent.vy),
);
const ballSpeed = computed(() =>
  Math.hypot(props.world.ball.vx, props.world.ball.vy),
);
const distance = computed(() =>
  Math.hypot(
    props.world.ball.x - props.world.agent.x,
    props.world.ball.y - props.world.agent.y,
  ),
);
const formatScore = (value: number) => {
  const rounded = Math.round(value * 100) / 100;
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(2)}`;
};
const valueLabel = (action: number) =>
  props.decision ? formatScore(props.decision.values[action]!) : "—";
const bounds = computed(() =>
  props.decision
    ? ([
        Math.min(...props.decision.values),
        Math.max(...props.decision.values),
      ] as const)
    : ([0, 0] as const),
);
const shade = (action: number) => {
  if (!props.decision) return 0;
  const [min, max] = bounds.value;
  return max - min < 1e-9
    ? 0.1
    : 0.04 + ((props.decision.values[action]! - min) / (max - min)) * 0.28;
};
</script>
<style scoped>
.soccer-inspector {
  min-width: 0;
  padding: 16px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 12px;
}
.soccer-inspector__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}
.soccer-inspector__header h2 {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.82rem;
  font-weight: 650;
}
.soccer-inspector__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}
.soccer-inspector__tabs {
  margin-bottom: 16px;
  height: 44px;
}
.soccer-inspector__tabs .v-btn {
  min-width: 88px;
  letter-spacing: 0;
}
.soccer-inspector__compass {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-areas: ". forward ." "left coast right" ". reverse .";
  gap: 4px;
}
.soccer-inspector__cell {
  display: flex;
  min-width: 0;
  min-height: 48px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 2px solid transparent;
  border-radius: 7px;
  background: rgba(var(--v-theme-primary), var(--action-shade));
}
.soccer-inspector__cell--chosen {
  border-color: rgb(var(--v-theme-warning));
}
.soccer-inspector__arrow {
  font-size: 1.05rem;
  line-height: 1.1;
  color: rgb(var(--v-theme-on-surface));
}
.soccer-inspector__choice {
  margin-top: 8px;
  min-height: 18px;
  text-align: center;
  font-size: 0.7rem;
  color: rgb(var(--v-theme-primary));
}
.soccer-inspector__readings > div {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  column-gap: 8px;
  padding: 6px 0;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.16);
}
.soccer-inspector__readings > div:first-child {
  padding-top: 0;
}
.soccer-inspector dt {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.68);
}
.soccer-inspector dd {
  font:
    600 0.95rem ui-monospace,
    monospace;
  font-variant-numeric: tabular-nums;
}
.soccer-inspector__reward--positive {
  color: rgb(var(--v-theme-primary));
}
.soccer-inspector__reward--negative {
  color: rgb(var(--v-theme-error));
}
.soccer-inspector__note {
  margin-top: 8px;
  font-size: 0.75rem;
  line-height: 1.7;
  color: rgba(var(--v-theme-on-surface), 0.68);
}
.soccer-inspector__details {
  margin-top: 12px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.soccer-inspector__details summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 44px;
  font-size: 0.8125rem;
  list-style: none;
  cursor: pointer;
}
.soccer-inspector__details summary::-webkit-details-marker {
  display: none;
}
.soccer-inspector__details summary:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
  border-radius: 4px;
}
.soccer-inspector__details[open] summary .v-icon {
  transform: rotate(180deg);
}
.soccer-inspector__extra {
  margin-block: 8px 20px;
}
.soccer-inspector__values {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.8125rem;
}
.soccer-inspector__values caption {
  margin-bottom: 8px;
  text-align: left;
  font-weight: 600;
}
.soccer-inspector__values th,
.soccer-inspector__values td {
  padding: 6px 0;
  text-align: left;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.soccer-inspector__values th {
  font-weight: 400;
}
.soccer-inspector__values td,
.soccer-inspector__values thead th:last-child {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 420px) {
  .soccer-inspector {
    padding: 10px;
  }
  .soccer-inspector__body {
    gap: 12px;
  }
  .soccer-inspector__cell {
    min-height: 44px;
  }
  .soccer-inspector__body--observation {
    grid-template-columns: 1fr;
  }
}
</style>
