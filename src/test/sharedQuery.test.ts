import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Fake Firestore: records every onSnapshot so tests can push snapshots / errors.
type FakeListen = {
  next: (snap: unknown) => void;
  error: (err: unknown) => void;
  unsubscribe: ReturnType<typeof vi.fn>;
};
const listens: FakeListen[] = [];
const getDocsMock = vi.fn();

vi.mock("firebase/firestore", () => ({
  onSnapshot: (_q: unknown, next: (s: unknown) => void, error: (e: unknown) => void) => {
    const unsubscribe = vi.fn();
    listens.push({ next, error, unsubscribe });
    return unsubscribe;
  },
  getDocs: (...args: unknown[]) => getDocsMock(...args),
}));

import { createSharedQuery } from "@/lib/sharedSubscription";

const snap = (name: string, fromCache = false) => ({ name, metadata: { fromCache } }) as never;
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("createSharedQuery", () => {
  beforeEach(() => {
    listens.length = 0;
    getDocsMock.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shares one Firestore listener between callers", () => {
    const shared = createSharedQuery(() => ({}) as never);
    const a = vi.fn();
    const b = vi.fn();
    shared.listen(a);
    shared.listen(b);
    expect(listens).toHaveLength(1);
    listens[0].next(snap("s1"));
    expect(a).toHaveBeenCalledWith(snap("s1"));
    expect(b).toHaveBeenCalledWith(snap("s1"));
  });

  it("gives a page opened again the current result, asynchronously, without a new listener", async () => {
    const shared = createSharedQuery(() => ({}) as never, 1000);
    const stop = shared.listen(vi.fn());
    listens[0].next(snap("s1"));
    stop();

    const again = vi.fn();
    shared.listen(again);
    expect(again).not.toHaveBeenCalled(); // not synchronous, like onSnapshot
    await flush();
    expect(again).toHaveBeenCalledWith(snap("s1"));
    expect(listens).toHaveLength(1);
  });

  it("closes the listener once nobody has used it for the keep-alive time", () => {
    vi.useFakeTimers();
    const shared = createSharedQuery(() => ({}) as never, 1000);
    const stop = shared.listen(vi.fn());
    listens[0].next(snap("s1"));
    stop();
    vi.advanceTimersByTime(999);
    expect(listens[0].unsubscribe).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(listens[0].unsubscribe).toHaveBeenCalledTimes(1);

    shared.listen(vi.fn());
    expect(listens).toHaveLength(2);
  });

  it("keeps the listener while any caller is still subscribed", () => {
    vi.useFakeTimers();
    const shared = createSharedQuery(() => ({}) as never, 1000);
    const stopA = shared.listen(vi.fn());
    shared.listen(vi.fn());
    stopA();
    vi.advanceTimersByTime(5000);
    expect(listens[0].unsubscribe).not.toHaveBeenCalled();
  });

  it("reports errors like onSnapshot and opens a fresh listener for the next caller", () => {
    const shared = createSharedQuery(() => ({}) as never);
    const next = vi.fn();
    const onError = vi.fn();
    shared.listen(next, onError);
    listens[0].error(new Error("denied"));
    expect(onError).toHaveBeenCalledTimes(1);

    const later = vi.fn();
    shared.listen(later);
    expect(listens).toHaveLength(2);
    listens[1].next(snap("s2"));
    expect(later).toHaveBeenCalledWith(snap("s2"));
    expect(next).not.toHaveBeenCalled(); // the failed caller gets nothing more
  });

  it("getOnce answers from a live listener without reading again", async () => {
    const shared = createSharedQuery(() => ({}) as never);
    shared.listen(vi.fn());
    listens[0].next(snap("live"));
    await expect(shared.getOnce()).resolves.toEqual(snap("live"));
    expect(getDocsMock).not.toHaveBeenCalled();
    expect(listens).toHaveLength(1);
  });

  it("getOnce opens the shared listener and resolves with the server result", async () => {
    const shared = createSharedQuery(() => ({}) as never);
    const p = shared.getOnce();
    expect(listens).toHaveLength(1);
    listens[0].next(snap("server"));
    await expect(p).resolves.toEqual(snap("server"));
    expect(getDocsMock).not.toHaveBeenCalled();
    // A second call reuses it.
    await expect(shared.getOnce()).resolves.toEqual(snap("server"));
    expect(listens).toHaveLength(1);
  });

  it("getOnce falls back to getDocs when only cached data is available or the listener fails", async () => {
    getDocsMock.mockResolvedValue(snap("getDocs"));
    const shared = createSharedQuery(() => ({}) as never);
    const p1 = shared.getOnce();
    listens[0].next(snap("cache", true));
    await expect(p1).resolves.toEqual(snap("getDocs"));

    const shared2 = createSharedQuery(() => ({}) as never);
    const p2 = shared2.getOnce();
    listens[1].error(new Error("boom"));
    await expect(p2).resolves.toEqual(snap("getDocs"));
    expect(getDocsMock).toHaveBeenCalledTimes(2);
  });
});
