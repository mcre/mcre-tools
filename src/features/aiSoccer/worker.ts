import type { SoccerCommand, SoccerMessage } from "./session";
import { SoccerSession } from "./session";
const worker = globalThis as unknown as {
  onmessage: ((event: MessageEvent<SoccerCommand>) => void) | null;
  postMessage: (message: SoccerMessage) => void;
};
let session: SoccerSession | undefined;
let id = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let previous = 0;
let published = 0;
const publish = () => {
  if (session)
    worker.postMessage({ type: "snapshot", snapshot: session.snapshot(id) });
  published = performance.now();
};
const pump = () => {
  timer = undefined;
  if (!session) return;
  try {
    const now = performance.now();
    session.advanceTime(Math.min(250, now - previous));
    previous = now;
    const running = session.isRunning;
    if (now - published >= 40 || !running) publish();
    if (running) timer = setTimeout(pump, 8);
  } catch {
    worker.postMessage({ type: "error", id });
  }
};
// eslint-disable-next-line unicorn/prefer-add-event-listener -- One command handler for the lifetime of this dedicated worker.
worker.onmessage = ({ data }) => {
  try {
    id = data.id;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    if (data.type === "reset") session = new SoccerSession(data.seed, data.id);
    else session?.command(data);
    publish();
    previous = performance.now();
    if (session?.isRunning) timer = setTimeout(pump, 8);
  } catch {
    worker.postMessage({ type: "error", id });
  }
};
