<template>
  <tool-heading :tool="tool" />

  <v-container class="soccer">
    <div class="soccer__layout">
      <section :aria-label="$t(`${key}.field`)" class="soccer__match">
        <header class="soccer__match-header">
          <span class="soccer__status" data-testid="soccer-status"
            ><span
              class="soccer__lamp"
              :class="{ 'soccer__lamp--active': state.running }"
            />{{ status }}</span
          >

          <span class="soccer__clock"
            >{{ (state.world.ticks / 120).toFixed(1)
            }}<small> / 12s</small></span
          >
        </header>

        <div class="soccer__pitch-wrap">
          <soccer-pitch
            :episode-id="state.episodeId"
            :mode="state.mode"
            :motion="state.visual"
            :reduced-motion="reducedMotion"
            :run-id="state.runId"
            :world="state.world"
          />

          <span v-if="scored" aria-hidden="true" class="soccer__goal"
            >GOAL!</span
          >
        </div>

        <div class="soccer__legend">
          <span><i class="soccer__agent-dot" />{{ $t(`${key}.agent`) }}</span>

          <span><i class="soccer__ball-dot" />{{ $t(`${key}.ball`) }}</span>

          <span class="soccer__legend-goal"
            >{{ $t(`${key}.goalDirection`) }} →</span
          >
        </div>
      </section>

      <aside class="soccer__panel" data-testid="soccer-controls">
        <div class="soccer__panel-heading">
          <h2>
            {{
              $t(
                `${key}.${state.mode === "training" ? "practice" : state.mode === "replay" ? "replayTitle" : "test"}`,
              )
            }}
          </h2>
        </div>

        <v-btn
          block
          class="soccer__button"
          color="primary"
          :disabled="primaryDisabled"
          height="48"
          :prepend-icon="state.running ? mdiPause : mdiPlay"
          variant="flat"
          @click="togglePlayback"
        >
          {{ $t(`${key}.${primaryLabel}`) }}
        </v-btn>

        <v-btn
          v-if="state.mode !== 'training'"
          block
          height="44"
          variant="text"
          @click="
            state.mode === 'replay' ? lab.endReplay() : lab.returnTraining()
          "
          >{{
            $t(
              `${key}.${state.mode === "replay" ? "closeReplay" : "returnTraining"}`,
            )
          }}</v-btn
        >

        <div v-if="state.mode === 'training'" class="soccer__speed">
          <span>{{ $t(`${key}.speed`) }}</span>

          <div
            :aria-label="$t(`${key}.speed`)"
            class="soccer__speed-options"
            role="group"
          >
            <v-btn
              v-for="speed in [1, 2, 4, 8]"
              :key="speed"
              :aria-pressed="state.speed === speed"
              :color="state.speed === speed ? 'primary' : undefined"
              :disabled="state.running && state.mode !== 'training'"
              height="44"
              :variant="state.speed === speed ? 'flat' : 'tonal'"
              @click="lab.setSpeed(speed)"
            >
              {{ $t(`${key}.speedValue`, { speed }) }}
            </v-btn>
          </div>
        </div>

        <p v-else class="soccer__help">{{ $t(`${key}.normalSpeed`) }}</p>

        <div v-if="state.mode !== 'replay'" class="soccer__progress-caption">
          <span>{{ $t(`${key}.progress`) }}</span>
        </div>

        <v-progress-linear
          v-if="state.mode !== 'replay'"
          :aria-label="$t(`${key}.progress`)"
          class="mt-2"
          color="primary"
          height="6"
          max="24000"
          :model-value="state.steps"
          rounded
          :transition="!reducedMotion"
        />

        <v-progress-linear
          v-else
          :aria-label="$t(`${key}.replayProgress`)"
          class="mt-2"
          color="primary"
          height="6"
          :max="state.replay.duration || 1"
          :model-value="state.replay.position"
          rounded
          :transition="!reducedMotion"
        />

        <p
          v-if="state.mode === 'training' && state.steps < 24000"
          class="soccer__remaining"
        >
          {{
            $t(`${key}.remaining`, {
              minutes: Math.ceil((24000 - state.steps) / 10 / state.speed / 60),
            })
          }}
        </p>
      </aside>

      <div class="soccer__observation-area">
        <v-alert
          v-if="successNotice"
          class="mb-3"
          color="primary"
          data-testid="soccer-success-notice"
          density="compact"
          role="status"
          variant="tonal"
          >{{ $t(`${key}.firstSuccess`) }}</v-alert
        >

        <div
          v-if="state.replay.availableLearned || state.replay.availableLastGoal"
          class="soccer__replays"
          data-testid="soccer-replays"
        >
          <v-btn
            v-if="state.replay.availableLearned"
            data-testid="soccer-replay-learned"
            :disabled="!canReplay"
            height="44"
            :prepend-icon="mdiReplay"
            variant="tonal"
            @click="playReplay('learned')"
            >{{ $t(`${key}.watchLearned`) }}</v-btn
          >

          <v-btn
            v-if="state.replay.availableLastGoal"
            data-testid="soccer-replay-last-goal"
            :disabled="!canReplay"
            height="44"
            :prepend-icon="mdiReplay"
            variant="tonal"
            @click="playReplay('last-goal')"
            >{{ $t(`${key}.watchLastGoal`) }}</v-btn
          >
        </div>

        <p
          v-if="instantReplayShown"
          class="soccer__help"
          data-testid="soccer-replay-result"
          role="status"
        >
          {{ $t(`${key}.replayResult`) }}
        </p>

        <soccer-inspector
          :decision="state.decision"
          :exploration="state.exploration"
          :show-exploration="state.mode === 'training'"
          :steps="state.steps"
          :world="state.world"
        />
      </div>

      <aside class="soccer__panel soccer__tests" data-testid="soccer-tests">
        <div class="soccer__panel-heading">
          <h2>{{ $t(`${key}.test`) }}</h2>
        </div>

        <p class="soccer__help">{{ $t(`${key}.testHelp`) }}</p>

        <v-btn
          :append-icon="mdiArrowTopRight"
          block
          class="soccer__button"
          :disabled="state.mode === 'replay'"
          height="48"
          variant="tonal"
          @click="lab.evaluate('basic', reducedMotion)"
        >
          {{ $t(`${key}.testBasic`) }}
        </v-btn>

        <v-btn
          :append-icon="mdiArrowTopRight"
          block
          class="soccer__button"
          :disabled="state.mode === 'replay'"
          height="48"
          variant="tonal"
          @click="lab.evaluate('application', reducedMotion)"
        >
          {{ $t(`${key}.testApplication`) }}
        </v-btn>

        <v-btn
          block
          class="mt-3"
          height="44"
          :prepend-icon="mdiRestart"
          variant="text"
          @click="lab.reset()"
          >{{ $t(`${key}.reset`) }}</v-btn
        >

        <p class="soccer__save-note">{{ $t(`${key}.noSave`) }}</p>
      </aside>
    </div>

    <p v-if="reducedMotion" class="soccer__motion-note">
      {{ $t(`${key}.reducedMotion`) }}
    </p>

    <p v-if="lab.error.value" class="soccer__error" role="alert">
      {{ $t(`${key}.error`) }}
    </p>

    <section
      v-if="state.test?.complete && state.mode !== 'replay'"
      aria-live="polite"
      class="soccer__result"
      data-testid="soccer-test-result"
    >
      <div>
        <h2>
          {{
            $t(
              `${key}.${state.mode === "application" ? "finish" : "basicResult"}`,
            )
          }}
        </h2>

        <p>{{ $t(`${key}.resultNote`) }}</p>
      </div>

      <div class="soccer__comparison">
        <div>
          <span>{{ $t(`${key}.before`) }}</span>

          <strong
            >{{ state.test.before
            }}<small> / {{ state.test.total }}</small></strong
          >
        </div>

        <span aria-hidden="true">→</span>

        <div>
          <span>{{ $t(`${key}.after`) }}</span>

          <strong
            >{{ state.test.after
            }}<small> / {{ state.test.total }}</small></strong
          >
        </div>
      </div>
    </section>

    <section :aria-label="$t(`${key}.stats`)" class="soccer__stats">
      <div>
        <span>{{ $t(`${key}.episodes`) }}</span>

        <strong data-testid="soccer-episodes"
          >{{ n(state.episodes)
          }}<small>{{ $t(`${key}.times`) }}</small></strong
        >
      </div>

      <div>
        <span>{{ $t(`${key}.goalRate`) }}</span>

        <strong
          >{{ goalRate === null ? "—" : goalRate
          }}<small v-if="goalRate !== null">%</small></strong
        >
      </div>
    </section>

    <section
      v-if="state.history.length > 1"
      :aria-label="$t(`${key}.chartTitle`)"
      class="soccer__history"
    >
      <div class="soccer__history-heading">
        <h2>{{ $t(`${key}.chartTitle`) }}</h2>
        <span>{{ $t(`${key}.chartWindow`) }}</span>
      </div>

      <svg
        :aria-label="$t(`${key}.chartAlt`)"
        class="soccer__chart"
        preserveAspectRatio="none"
        role="img"
        viewBox="0 0 600 100"
      >
        <path
          d="M0 10H600M0 50H600M0 90H600"
          fill="none"
          stroke="currentColor"
          stroke-opacity=".12"
        />

        <polyline
          fill="none"
          :points="chartPoints"
          stroke="rgb(var(--v-theme-primary))"
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2.5"
          vector-effect="non-scaling-stroke"
        />
      </svg>

      <div class="soccer__chart-axis">
        <span>{{ $t(`${key}.earlier`) }}</span>

        <span>{{ $t(`${key}.recent`) }}</span>
      </div>
    </section>

    <tool-guide :tool="tool" :topics="['learning', 'physics', 'session']" />
  </v-container>
</template>
<script lang="ts" setup>
import {
  mdiArrowTopRight,
  mdiPause,
  mdiPlay,
  mdiReplay,
  mdiRestart,
} from "@mdi/js";
import { useHead } from "@unhead/vue";
import { useI18n } from "vue-i18n";
const tool = "ai-soccer";
const key = `tools.${tool}`;
const { t, n } = useI18n();
useHead(useHeaderUtil().getHead(tool));
const lab = useAiSoccer();
const state = lab.state;
const reducedMotion = ref(false);
const scored = ref(false);
const successNotice = ref(false);
const instantReplayShown = ref(false);
let announcedSuccess = false;
let goalTimer: ReturnType<typeof setTimeout> | undefined;
let successTimer: ReturnType<typeof setTimeout> | undefined;
const clearGoal = () => {
  clearTimeout(goalTimer);
  scored.value = false;
};
watch(state, (current, previous) => {
  if (current.runId !== previous.runId) {
    clearGoal();
    clearTimeout(successTimer);
    successNotice.value = false;
    announcedSuccess = false;
    instantReplayShown.value = false;
  }
  if (
    current.firstSuccessAt !== null &&
    current.replay.availableLearned &&
    !announcedSuccess
  ) {
    announcedSuccess = true;
    successNotice.value = true;
    successTimer = setTimeout(() => {
      successNotice.value = false;
    }, 6000);
  }
  const last = current.history.at(-1);
  const newTrainingGoal =
    current.mode === "training" &&
    last?.goal &&
    last.episode > (previous.history.at(-1)?.episode ?? 0);
  const newTestGoal =
    (current.mode === "basic" || current.mode === "application") &&
    (current.test?.after ?? 0) > (previous.test?.after ?? 0);
  const replayGoal =
    current.mode === "replay" &&
    current.world.outcome === "goal" &&
    (previous.mode !== "replay" || previous.world.outcome !== "goal");
  if (current.mode !== previous.mode) clearGoal();
  if (!reducedMotion.value && (newTrainingGoal || newTestGoal || replayGoal)) {
    clearGoal();
    scored.value = true;
    goalTimer = setTimeout(() => {
      scored.value = false;
    }, 750);
  }
});
onScopeDispose(() => {
  clearTimeout(goalTimer);
  clearTimeout(successTimer);
});
const completed = computed(
  () => state.value.steps >= 24_000 && !state.value.checking,
);
const primaryDisabled = computed(
  () =>
    !state.value.running &&
    (state.value.mode === "training"
      ? completed.value
      : state.value.mode !== "replay" && state.value.test?.complete),
);
const primaryLabel = computed(() => {
  const s = state.value;
  if (s.running) return "pause";
  if (s.mode === "replay") return "resumeReplay";
  if (s.mode !== "training")
    return s.test?.complete ? "finishedTest" : "resumeTest";
  if (s.checking) return "resumeChecking";
  if (completed.value) return "trainingDone";
  return s.steps ? "resumeTraining" : "start";
});
const canReplay = computed(
  () =>
    state.value.mode === "training" ||
    (state.value.mode !== "replay" && state.value.test?.complete === true),
);
const playReplay = (source: "learned" | "last-goal") => {
  instantReplayShown.value = reducedMotion.value;
  successNotice.value = false;
  lab.replay(source, reducedMotion.value);
};
const status = computed(() => {
  const s = state.value;
  if (s.mode === "replay")
    return t(`${key}.${s.running ? "replaying" : "replayPaused"}`);
  if (s.test?.complete)
    return t(`${key}.${s.mode === "application" ? "finish" : "testDone"}`);
  if (s.mode !== "training" && s.test)
    return t(`${key}.testing`, {
      index: s.test.index + 1,
      total: s.test.total,
    });
  if (s.checking)
    return t(`${key}.${s.running ? "checking" : "checkingPaused"}`);
  if (completed.value) return t(`${key}.practiceDone`);
  return t(`${key}.${s.running ? "training" : s.steps ? "paused" : "ready"}`);
});
const goalRate = computed(() => {
  const recent = state.value.history.slice(-50);
  return recent.length > 0
    ? Math.round(
        (recent.filter((episode) => episode.goal).length / recent.length) * 100,
      )
    : null;
});
const chartPoints = computed(() => {
  const history = state.value.history;
  const start = (history[0]?.episode ?? 1) > 1 ? 49 : 0;
  const visible = history.slice(start);
  return visible
    .map((_, i) => {
      const end = start + i;
      const window = history.slice(Math.max(0, end - 49), end + 1);
      const rate =
        window.filter((episode) => episode.goal).length / window.length;
      return `${(i / Math.max(1, visible.length - 1)) * 600},${90 - rate * 80}`;
    })
    .join(" ");
});
const togglePlayback = () => {
  if (state.value.running) lab.pause();
  else lab.start();
};
let preference: MediaQueryList | undefined;
const updateMotion = () => {
  reducedMotion.value = preference?.matches ?? false;
  if (reducedMotion.value) {
    clearGoal();
    if (state.value.mode === "replay") {
      instantReplayShown.value = true;
      lab.endReplay();
    }
  }
};
const visibility = () => {
  if (document.hidden) lab.pause();
};
const pagehide = () => lab.pause();
const route = useRoute();
watch(
  () => route.path,
  () => lab.pause(),
);
onMounted(() => {
  preference = window.matchMedia("(prefers-reduced-motion: reduce)");
  updateMotion();
  preference.addEventListener("change", updateMotion);
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", pagehide);
});
onUnmounted(() => {
  preference?.removeEventListener("change", updateMotion);
  document.removeEventListener("visibilitychange", visibility);
  window.removeEventListener("pagehide", pagehide);
});
</script>
<style scoped>
.soccer {
  color: rgb(var(--v-theme-on-surface));
  padding-top: 0;
}
.soccer__layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 288px;
  gap: 24px;
  align-items: start;
}
.soccer__match {
  min-width: 0;
  grid-column: 1;
  grid-row: 1;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 12px;
  padding: 16px;
}
.soccer__match-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 14px;
}
.soccer__status {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 0.82rem;
  font-weight: 650;
}
.soccer__lamp {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.45);
  flex-shrink: 0;
}
.soccer__lamp--active {
  background: rgb(var(--v-theme-success));
}
.soccer__clock {
  white-space: nowrap;
  font:
    600 1.1rem ui-monospace,
    monospace;
  font-variant-numeric: tabular-nums;
}
.soccer__clock small {
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 0.72rem;
  font-weight: 400;
}
.soccer__pitch-wrap {
  position: relative;
}
.soccer__goal {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: #fff3cf;
  font-size: clamp(1.8rem, 5vw, 3.5rem);
  font-weight: 900;
  letter-spacing: 0.06em;
  text-shadow: 0 2px 12px #144634;
  pointer-events: none;
}
.soccer__legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  margin-top: 14px;
  font-size: 0.73rem;
  color: rgba(var(--v-theme-on-surface), 0.68);
}
.soccer__legend > span {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}
.soccer__legend i {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  display: inline-block;
}
.soccer__agent-dot {
  background: #ffce73;
}
.soccer__ball-dot {
  background: #fff;
  border: 1px solid #b1bdb6;
}
.soccer__legend-goal {
  margin-left: auto;
}
.soccer__panel {
  min-width: 0;
  grid-column: 2;
  grid-row: 1;
  background: rgba(var(--v-theme-on-surface), 0.04);
  border-radius: 12px;
  padding: 22px;
}
.soccer__observation-area {
  grid-column: 1;
  grid-row: 2;
  min-width: 0;
}
.soccer__tests {
  grid-column: 2;
  grid-row: 2;
}
.soccer__replays {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}
.soccer__replays .v-btn {
  min-width: 0;
  max-width: 100%;
  letter-spacing: 0;
  white-space: normal;
}
.soccer__panel-heading {
  display: flex;
  align-items: center;
  gap: 9px;
}
.soccer h2 {
  font-size: 0.96rem;
  font-weight: 700;
}
.soccer__help {
  font-size: 0.875rem;
  color: rgba(var(--v-theme-on-surface), 0.68);
  line-height: 1.8;
  margin: 8px 0 14px;
}
.soccer__button {
  margin-block: 8px;
  letter-spacing: 0;
}
.soccer__speed {
  margin: 18px 0 14px;
  font-size: 0.875rem;
}
.soccer__speed-options {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  margin-top: 6px;
  gap: 4px;
}
.soccer__speed-options .v-btn {
  min-width: 0;
  padding-inline: 8px;
  letter-spacing: 0;
}
.soccer__progress-caption {
  display: flex;
  justify-content: space-between;
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.68);
}
.soccer__remaining {
  margin-top: 8px;
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 0.75rem;
}
.soccer__save-note {
  margin-top: 8px;
  font-size: 0.75rem;
  line-height: 1.8;
  color: rgba(var(--v-theme-on-surface), 0.68);
}
.soccer__stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  margin-top: 28px;
  padding: 22px 0;
  gap: 16px;
}
.soccer__stats > div {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.soccer__stats span {
  font-size: 0.875rem;
  color: rgba(var(--v-theme-on-surface), 0.68);
}
.soccer__stats strong {
  font-size: clamp(1.2rem, 3vw, 1.9rem);
  font-weight: 600;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
.soccer__stats small {
  font-size: 0.7rem;
  margin-left: 4px;
  font-weight: 400;
}
.soccer__history {
  margin-top: 24px;
}
.soccer__history-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.soccer__history-heading span,
.soccer__chart-axis {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.68);
}
.soccer__chart {
  display: block;
  width: 100%;
  height: 100px;
  margin-top: 14px;
}
.soccer__chart-axis {
  display: flex;
  justify-content: space-between;
}
.soccer__result {
  background: rgba(var(--v-theme-on-surface), 0.04);
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 24px;
  margin-top: 24px;
  padding: 24px;
  border-radius: 14px;
}
.soccer__result p {
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 0.875rem;
  margin-top: 6px;
}
.soccer__comparison {
  display: flex;
  align-items: center;
  gap: 20px;
}
.soccer__comparison > div {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.soccer__comparison span {
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 0.875rem;
}
.soccer__comparison strong {
  font-size: 1.8rem;
  font-weight: 600;
}
.soccer__comparison small {
  font-size: 0.9rem;
  color: rgba(var(--v-theme-on-surface), 0.68);
}
.soccer__motion-note,
.soccer__error {
  margin-top: 16px;
  font-size: 0.875rem;
}
.soccer__error {
  color: rgb(var(--v-theme-error));
}
@media (max-width: 900px) {
  .soccer__layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .soccer__match,
  .soccer__panel,
  .soccer__observation-area {
    grid-column: auto;
    grid-row: auto;
  }
  .soccer__panel {
    padding: 20px;
  }
}
@media (max-width: 420px) {
  :deep(h1) {
    font-size: 1.5rem;
  }
  .soccer {
    padding-left: 0;
    padding-right: 0;
  }
  .soccer__match {
    padding: 10px;
  }
  .soccer__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 24px;
  }
  .soccer__status {
    font-size: 0.73rem;
  }
  .soccer__legend {
    gap: 12px;
  }
}
</style>
