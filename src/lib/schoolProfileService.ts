// School Profile for the website: read once per visit (1 Firestore read),
// kept in localStorage so the login page paints with the right name at once.
import { useEffect, useSyncExternalStore } from "react";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "./firebase";
import {
  SCHOOL_PROFILE_COLLECTION,
  SCHOOL_PROFILE_DOC_ID,
  normalizeSchoolProfile,
  validateSchoolProfile,
  type SchoolProfile,
} from "../../functions/src/schoolProfileLogic";

export * from "../../functions/src/schoolProfileLogic";

export const FIREBASE_PROJECT_ID = (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined) ?? "";
const CACHE_KEY = `schoolProfile:${FIREBASE_PROJECT_ID}`;

type State = {
  profile: SchoolProfile;
  /** True once Firestore answered (even if the document does not exist yet). */
  loaded: boolean;
  /** True when app_settings/school exists. False → still on the built-in default. */
  saved: boolean;
};

function readCache(): SchoolProfile {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return normalizeSchoolProfile(raw ? JSON.parse(raw) : null, FIREBASE_PROJECT_ID);
  } catch {
    return normalizeSchoolProfile(null, FIREBASE_PROJECT_ID);
  }
}

let state: State = { profile: readCache(), loaded: false, saved: false };
const listeners = new Set<() => void>();
let loading: Promise<SchoolProfile> | null = null;

function setState(next: State) {
  state = next;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(next.profile));
  } catch {
    /* private mode: fine */
  }
  if (typeof document !== "undefined") document.title = `${next.profile.name} | School Portal`;
  listeners.forEach((l) => l());
}

const profileRef = () => doc(db, SCHOOL_PROFILE_COLLECTION, SCHOOL_PROFILE_DOC_ID);

/** Last known profile, without waiting. */
export function getSchoolProfileSync(): SchoolProfile {
  return state.profile;
}

/** Profile from Firestore (fetched once per visit, then cached). */
export function getSchoolProfile(): Promise<SchoolProfile> {
  if (!loading) {
    loading = getDoc(profileRef())
      .then((snap) => {
        setState({
          profile: normalizeSchoolProfile(snap.exists() ? snap.data() : null, FIREBASE_PROJECT_ID),
          loaded: true,
          saved: snap.exists(),
        });
        return state.profile;
      })
      .catch((err) => {
        console.warn("School profile could not be loaded; using the last known one.", err);
        loading = null; // try again next time
        return state.profile;
      });
  }
  return loading;
}

/** The school's generated-ID prefix (SVV → SVVP0001, SVVF01, …). */
export async function getIdPrefix(): Promise<string> {
  return (await getSchoolProfile()).idPrefix;
}

export async function saveSchoolProfile(profile: SchoolProfile, updatedBy?: string): Promise<SchoolProfile> {
  const clean = normalizeSchoolProfile(profile, FIREBASE_PROJECT_ID);
  const errors = validateSchoolProfile(clean);
  if (errors.length) throw new Error(errors[0]);
  await setDoc(profileRef(), { ...clean, updatedAt: serverTimestamp(), updatedBy: updatedBy ?? null });
  setState({ profile: clean, loaded: true, saved: true });
  return clean;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Profile plus load status, for the School Settings page. */
export function useSchoolProfileState(): State {
  const s = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    void getSchoolProfile();
  }, []);
  return s;
}

/** The current school's profile; re-renders when it loads or is saved. */
export function useSchoolProfile(): SchoolProfile {
  return useSchoolProfileState().profile;
}
