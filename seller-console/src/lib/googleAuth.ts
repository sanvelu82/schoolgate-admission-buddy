// Google sign-in for the seller console (Google Identity Services, token flow).
//
// No backend and no secret: the browser gets a 1-hour access token for the
// seller's own Google account. The token is kept in sessionStorage, so it is
// gone when the tab is closed.
import { GOOGLE_CLIENT_ID } from "../config";

const SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/datastore", // read/write Firestore in projects you own
  "https://www.googleapis.com/auth/firebase.readonly", // list your Firebase projects
].join(" ");

const STORE_KEY = "danubeConsoleSession";

export interface Session {
  token: string;
  expiresAt: number;
  email: string;
}

type TokenResponse = { access_token?: string; expires_in?: number; error?: string; error_description?: string };
type TokenClient = { requestAccessToken: (opts?: { prompt?: string }) => void };
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (cfg: {
            client_id: string;
            scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string; message?: string }) => void;
          }) => TokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

let gisLoading: Promise<void> | null = null;

function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!gisLoading) {
    gisLoading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        gisLoading = null;
        reject(new Error("Couldn't load Google sign-in. Check your internet connection."));
      };
      document.head.appendChild(s);
    });
  }
  return gisLoading;
}

export function savedSession(): Session | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? "null") as Session | null;
    return s && s.expiresAt > Date.now() + 60_000 ? s : null;
  } catch {
    return null;
  }
}

export async function signIn(): Promise<Session> {
  if (!GOOGLE_CLIENT_ID) throw new Error("Google sign-in isn't set up yet. Add the OAuth client ID (see seller-console/README.md).");
  await loadGis();
  const token = await new Promise<TokenResponse>((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPES,
      callback: (r) => (r.error ? reject(new Error(r.error_description || r.error)) : resolve(r)),
      error_callback: (e) => reject(new Error(e.type === "popup_closed" ? "Sign-in window was closed." : e.message || e.type)),
    });
    client.requestAccessToken({ prompt: "" });
  });
  const accessToken = token.access_token!;
  const info = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  }).then((r) => (r.ok ? r.json() : {})) as { email?: string };
  const session: Session = {
    token: accessToken,
    expiresAt: Date.now() + (token.expires_in ?? 3600) * 1000,
    email: String(info.email ?? ""),
  };
  sessionStorage.setItem(STORE_KEY, JSON.stringify(session));
  return session;
}

export function signOut(session: Session | null) {
  sessionStorage.removeItem(STORE_KEY);
  if (session?.token && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(session.token);
}
