import {
  getDocs,
  onSnapshot,
  type DocumentData,
  type FirestoreError,
  type Query,
  type QuerySnapshot,
  type Unsubscribe,
} from "firebase/firestore";

export function createSharedSubscription<T>(
  queryObj: Query,
  mapper: (snapshot: any) => T[],
  sortBy?: (a: T, b: T) => number
) {
  let cachedData: T[] | null = null;
  let subscribers: Array<{
    callback: (data: T[]) => void;
    onError?: (error: unknown) => void;
  }> = [];
  let unsubscribe: Unsubscribe | null = null;

  return (
    callback: (data: T[]) => void,
    onError?: (error: unknown) => void
  ): Unsubscribe => {
    subscribers.push({ callback, onError });

    if (cachedData !== null) {
      callback(cachedData);
    }

    if (!unsubscribe) {
      unsubscribe = onSnapshot(
        queryObj,
        (snapshot) => {
          let data = mapper(snapshot);
          if (sortBy) {
            data.sort(sortBy);
          }
          cachedData = data;
          subscribers.forEach((sub) => sub.callback(data));
        },
        (error) => {
          subscribers.forEach((sub) => sub.onError?.(error));
        }
      );
    }

    return () => {
      subscribers = subscribers.filter((sub) => sub.callback !== callback);
      // We purposefully do not unsubscribe from the Firestore listener here.
      // This keeps the subscription active across route changes, avoiding
      // massive read spikes when components unmount and remount frequently.
    };
  };
}

/**
 * How long a shared listener stays open after the last page using it closes.
 * Coming back to a page within this time costs no Firestore reads; after it,
 * the listener is closed so an unused query stops costing reads.
 */
export const SHARED_QUERY_KEEP_ALIVE_MS = 10 * 60 * 1000;

export interface SharedQuery {
  /**
   * Drop-in replacement for `onSnapshot(query, next, error)`. Every caller gets
   * the same snapshots it would get from its own listener, but all callers (and
   * pages opened again within the keep-alive time) share one Firestore listener,
   * so the collection is downloaded once instead of on every page visit.
   */
  listen(
    next: (snapshot: QuerySnapshot<DocumentData>) => void,
    error?: (error: FirestoreError) => void,
  ): Unsubscribe;
  /**
   * Drop-in replacement for `getDocs(query)`. Answers from the shared listener
   * when it holds the current result (no reads); otherwise it opens the shared
   * listener so later calls and pages can reuse it. Falls back to `getDocs` when
   * the server can't confirm the result (offline) or the listener fails.
   */
  getOnce(): Promise<QuerySnapshot<DocumentData>>;
}

export function createSharedQuery(
  makeQuery: () => Query<DocumentData>,
  keepAliveMs: number = SHARED_QUERY_KEEP_ALIVE_MS,
): SharedQuery {
  type Listener = {
    next: (snapshot: QuerySnapshot<DocumentData>) => void;
    error?: (error: FirestoreError) => void;
  };

  let queryObj: Query<DocumentData> | null = null;
  const getQuery = () => (queryObj ??= makeQuery());

  const listeners = new Set<Listener>();
  let unsubscribe: Unsubscribe | null = null;
  let latest: QuerySnapshot<DocumentData> | null = null;
  let releaseTimer: ReturnType<typeof setTimeout> | null = null;

  const cancelRelease = () => {
    if (releaseTimer !== null) {
      clearTimeout(releaseTimer);
      releaseTimer = null;
    }
  };

  const scheduleRelease = () => {
    cancelRelease();
    if (listeners.size > 0 || !unsubscribe) return;
    releaseTimer = setTimeout(() => {
      releaseTimer = null;
      if (listeners.size === 0 && unsubscribe) {
        unsubscribe();
        unsubscribe = null;
        latest = null;
      }
    }, keepAliveMs);
  };

  const start = () => {
    if (unsubscribe) return;
    unsubscribe = onSnapshot(
      getQuery(),
      (snapshot) => {
        latest = snapshot;
        for (const listener of Array.from(listeners)) listener.next(snapshot);
      },
      (error) => {
        // Firestore has already closed this listener. Like a plain onSnapshot,
        // the callers it served get the error and no further snapshots; the next
        // caller opens a fresh listener.
        const failed = Array.from(listeners);
        listeners.clear();
        unsubscribe = null;
        latest = null;
        cancelRelease();
        for (const listener of failed) listener.error?.(error);
      },
    );
  };

  const listen: SharedQuery["listen"] = (next, error) => {
    const listener: Listener = { next, error };
    listeners.add(listener);
    cancelRelease();
    if (unsubscribe && latest) {
      // Deliver the current result asynchronously, as onSnapshot does.
      const snapshot = latest;
      Promise.resolve().then(() => {
        if (listeners.has(listener) && latest === snapshot) listener.next(snapshot);
      });
    } else {
      start();
    }
    return () => {
      if (listeners.delete(listener)) scheduleRelease();
    };
  };

  const getOnce: SharedQuery["getOnce"] = () => {
    if (unsubscribe && latest && !latest.metadata.fromCache) {
      scheduleRelease();
      return Promise.resolve(latest);
    }
    return new Promise((resolve) => {
      let settled = false;
      let stop: Unsubscribe | null = null;
      const finish = (snapshot: QuerySnapshot<DocumentData> | null) => {
        if (settled) return;
        settled = true;
        Promise.resolve().then(() => stop?.());
        resolve(snapshot && !snapshot.metadata.fromCache ? snapshot : getDocs(getQuery()));
      };
      stop = listen(
        (snapshot) => finish(snapshot),
        () => finish(null),
      );
    });
  };

  return { listen, getOnce };
}
