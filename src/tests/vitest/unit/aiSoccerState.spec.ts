import { describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";
import { useAiSoccer } from "@/composables/useAiSoccer";
import { SoccerSession } from "@/features/aiSoccer/session";

describe("soccer UI worker lifecycle", () => {
  it("creates no worker until needed, rejects stale replies, and disposes it", () => {
    const worker = {
      postMessage: vi.fn(),
      terminate: vi.fn(),
      onmessage: null as ((event: MessageEvent) => void) | null,
      onerror: null,
    };
    const factory = vi.fn(() => worker as unknown as Worker);
    const scope = effectScope();
    const lab = scope.run(() => useAiSoccer(factory))!;
    expect(factory).not.toHaveBeenCalled();
    lab.start();
    expect(factory).toHaveBeenCalledOnce();
    const oldId = worker.postMessage.mock.calls.at(-1)![0].id;
    lab.reset();
    const newId = worker.postMessage.mock.calls.at(-1)![0].id;
    const session = new SoccerSession(1);
    session.training.steps = 50;
    worker.onmessage!({
      data: { type: "snapshot", snapshot: session.snapshot(oldId) },
    } as MessageEvent);
    expect(lab.state.value.steps).toBe(0);
    worker.onmessage!({
      data: { type: "snapshot", snapshot: session.snapshot(newId) },
    } as MessageEvent);
    expect(lab.state.value.steps).toBe(50);
    lab.pause();
    expect(worker.postMessage.mock.calls.at(-1)![0].type).toBe("pause");
    scope.stop();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
  it("can recreate a failed worker when playing again", () => {
    const worker = {
      postMessage: vi.fn(),
      terminate: vi.fn(),
      onmessage: null,
      onerror: null as (() => void) | null,
    };
    const factory = vi.fn(() => worker as unknown as Worker);
    const scope = effectScope();
    const lab = scope.run(() => useAiSoccer(factory))!;
    lab.start();
    worker.onerror!();
    expect(lab.error.value).toBe(true);
    lab.reset();
    lab.start();
    expect(factory).toHaveBeenCalledTimes(2);
    expect(lab.error.value).toBe(false);
    scope.stop();
  });

  it("sends replay and return commands with fresh request identifiers", () => {
    const worker = {
      postMessage: vi.fn(),
      terminate: vi.fn(),
      onmessage: null,
      onerror: null,
    };
    const scope = effectScope();
    const lab = scope.run(() =>
      useAiSoccer(() => worker as unknown as Worker),
    )!;
    lab.replay("learned");
    expect(worker.postMessage.mock.calls.at(-1)![0]).toMatchObject({
      type: "replay",
      source: "learned",
      instant: false,
    });
    const replayId = worker.postMessage.mock.calls.at(-1)![0].id;
    lab.endReplay();
    expect(worker.postMessage.mock.calls.at(-1)![0]).toEqual({
      type: "end-replay",
      id: replayId + 1,
    });
    lab.returnTraining();
    expect(worker.postMessage.mock.calls.at(-1)![0]).toEqual({
      type: "return-training",
      id: replayId + 2,
    });
    lab.replay("last-goal", true);
    expect(worker.postMessage.mock.calls.at(-1)![0]).toEqual({
      type: "replay",
      source: "last-goal",
      instant: true,
      id: replayId + 3,
    });
    scope.stop();
  });
});
