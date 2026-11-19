import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acquireHub, throttleLatest } from "./shared-channel";

let topic = 0;
const nextTopic = () => `test:${++topic}`;
function fakeHub() {
  let finishClose!: () => void;
  const hub = {
    opened: 0,
    close: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishClose = resolve;
        }),
    ),
    finishClose: () => finishClose(),
  };
  return hub;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("shared realtime hubs", () => {
  it("reuses the live hub when a component remounts (Strict Mode)", () => {
    const t = nextTopic();
    const create = vi.fn(() => fakeHub());
    const first = acquireHub(t, create);
    first.release();
    const second = acquireHub(t, create);
    expect(second.hub).toBe(first.hub);
    expect(create).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(first.hub.close).not.toHaveBeenCalled();
  });

  it("closes only after the last user has been gone for a moment", () => {
    const t = nextTopic();
    const a = acquireHub(t, () => fakeHub());
    const b = acquireHub(t, () => fakeHub());
    a.release();
    a.release(); // releasing twice is harmless
    vi.advanceTimersByTime(5000);
    expect(a.hub.close).not.toHaveBeenCalled();
    b.release();
    vi.advanceTimersByTime(1000);
    expect(a.hub.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(a.hub.close).toHaveBeenCalledTimes(1);
  });

  it("opens a fresh hub only after the previous one has fully closed", async () => {
    const t = nextTopic();
    const old = acquireHub(t, () => fakeHub());
    old.release();
    vi.advanceTimersByTime(2000);
    expect(old.hub.close).toHaveBeenCalled();

    let previousClosed: Promise<void> | undefined;
    const fresh = acquireHub(t, (previous) => {
      previousClosed = previous;
      return fakeHub();
    });
    expect(fresh.hub).not.toBe(old.hub);
    let opened = false;
    void previousClosed!.then(() => {
      opened = true;
    });
    await Promise.resolve();
    expect(opened).toBe(false);
    old.hub.finishClose();
    await vi.waitFor(() => expect(opened).toBe(true));
  });
});

describe("presence send throttle", () => {
  it("sends the first update at once, then at most one per interval", () => {
    const sent: number[] = [];
    let state = 0;
    const sender = throttleLatest(() => sent.push(state), 2000);
    state = 1;
    sender.schedule();
    vi.advanceTimersByTime(0);
    expect(sent).toEqual([1]);
    // A burst of seat clicks inside the window...
    for (state = 2; state <= 6; state++) {
      sender.schedule();
      vi.advanceTimersByTime(100);
    }
    expect(sent).toEqual([1]);
    // ...becomes one send, with the latest selection.
    state = 9;
    vi.advanceTimersByTime(2000);
    expect(sent).toEqual([1, 9]);
  });

  it("drops a queued send when cancelled", () => {
    const send = vi.fn();
    const sender = throttleLatest(send, 2000);
    sender.schedule();
    sender.cancel();
    vi.advanceTimersByTime(5000);
    expect(send).not.toHaveBeenCalled();
  });
});
