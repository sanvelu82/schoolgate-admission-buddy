import { useEffect, useSyncExternalStore } from "react";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "./firebase";
import {
  EMPTY_FESTIVAL_CONFIG,
  parseFestivalConfig,
  serializeFestivalConfig,
  type FestivalConfig,
} from "./festivalLogic";

const CACHE_KEY = "svv.festivals.config.v1";
const REFRESH_COOLDOWN_MS = 30 * 60 * 1000;

function readCache(): FestivalConfig {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return EMPTY_FESTIVAL_CONFIG;
    return parseFestivalConfig(JSON.parse(raw));
  } catch {
    return EMPTY_FESTIVAL_CONFIG;
  }
}

function writeCache(config: FestivalConfig): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(serializeFestivalConfig(config)));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

let currentConfig: FestivalConfig = readCache();
let lastFetchedAt = 0;
let inFlight: Promise<FestivalConfig> | null = null;
const listeners = new Set<() => void>();

function emit(next: FestivalConfig): void {
  currentConfig = next;
  writeCache(next);
  listeners.forEach((fn) => fn());
}

export async function refreshFestivalConfig(force = false): Promise<FestivalConfig> {
  if (!force && lastFetchedAt > 0 && Date.now() - lastFetchedAt < REFRESH_COOLDOWN_MS) {
    return currentConfig;
  }
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const snap = await getDoc(doc(db, "app_settings", "festivals"));
      lastFetchedAt = Date.now();
      if (snap.exists()) {
        emit(parseFestivalConfig(snap.data()));
      } else {
        emit(EMPTY_FESTIVAL_CONFIG);
      }
    } catch (err) {
      console.warn("Could not refresh festival settings; using cache:", err);
    } finally {
      inFlight = null;
    }
    return currentConfig;
  })();

  return inFlight;
}

export async function saveFestivalConfig(
  config: FestivalConfig,
  updatedBy: string
): Promise<FestivalConfig> {
  const payload = serializeFestivalConfig(config);
  await setDoc(doc(db, "app_settings", "festivals"), {
    ...payload,
    updatedAt: serverTimestamp(),
    updatedBy,
  });
  lastFetchedAt = Date.now();
  const normalized = parseFestivalConfig(payload);
  emit(normalized);
  return normalized;
}

export function useFestivalConfig(): FestivalConfig {
  const snap = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => currentConfig,
    () => EMPTY_FESTIVAL_CONFIG
  );

  useEffect(() => {
    refreshFestivalConfig();
  }, []);

  return snap;
}
