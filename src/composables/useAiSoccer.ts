import type { SoccerCommand, SoccerMessage } from "@/features/aiSoccer/session";
import { initialSoccerSnapshot } from "@/features/aiSoccer/session";

export const useAiSoccer = (
  factory = () =>
    new Worker(new URL("../features/aiSoccer/worker.ts", import.meta.url), {
      type: "module",
    }),
) => {
  const state = shallowRef(initialSoccerSnapshot());
  const error = ref(false);
  let worker: Worker | undefined;
  let requestId = 0;
  let seed = 1;
  type Request = SoccerCommand extends infer Command
    ? Command extends SoccerCommand
      ? Omit<Command, "id">
      : never
    : never;
  const ensureWorker = () => {
    if (worker) return worker;
    worker = factory();
    // eslint-disable-next-line unicorn/prefer-add-event-listener -- This private worker has a single owner and is terminated on disposal.
    worker.onmessage = ({ data }: MessageEvent<SoccerMessage>) => {
      if (data.type === "error") {
        if (data.id === requestId) {
          error.value = true;
          state.value = { ...state.value, running: false };
        }
      } else if (data.snapshot.id === requestId) state.value = data.snapshot;
    };
    // eslint-disable-next-line unicorn/prefer-add-event-listener -- Same private worker lifecycle as the message handler.
    worker.onerror = () => {
      error.value = true;
      state.value = { ...state.value, running: false };
    };
    worker.postMessage({ id: ++requestId, type: "reset", seed });
    return worker;
  };
  const send = (command: Request) => {
    try {
      ensureWorker().postMessage({ ...command, id: ++requestId });
    } catch {
      error.value = true;
      state.value = { ...state.value, running: false };
    }
  };
  const start = () => {
    send({ type: "start" });
  };
  const pause = () => {
    if (worker) send({ type: "pause" });
  };
  const setSpeed = (speed: number) => {
    if (![1, 2, 4, 8].includes(speed)) return;
    state.value = { ...state.value, speed };
    send({ type: "speed", speed });
  };
  const evaluate = (scope: "basic" | "application", instant = false) =>
    send({ type: "evaluate", scope, instant });
  const replay = (source: "learned" | "last-goal", instant = false) =>
    send({ type: "replay", source, instant });
  const endReplay = () => send({ type: "end-replay" });
  const returnTraining = () => send({ type: "return-training" });
  const reset = () => {
    seed = (seed % 5) + 1;
    if (error.value) {
      worker?.terminate();
      worker = undefined;
    }
    error.value = false;
    if (worker) send({ type: "reset", seed });
    state.value = initialSoccerSnapshot();
  };
  onScopeDispose(() => worker?.terminate());
  return {
    state: readonly(state),
    error: readonly(error),
    start,
    pause,
    reset,
    setSpeed,
    evaluate,
    replay,
    endReplay,
    returnTraining,
  };
};
