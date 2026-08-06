import { onSnapshot, type Query, type Unsubscribe, type FirestoreError } from "firebase/firestore";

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
