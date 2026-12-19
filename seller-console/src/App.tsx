// Seller console: sign in with the Google account that owns the schools'
// Firebase projects, then manage every school's license from one screen.
// Add ?demo to the address to try it with made-up schools.
import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DemoBackend, GoogleBackend, type Backend } from "./lib/backend";
import { savedSession, signIn, signOut, type Session } from "./lib/googleAuth";
import { GOOGLE_CLIENT_ID } from "./config";
import { Dashboard } from "./components/Dashboard";

const DEMO = new URLSearchParams(window.location.search).has("demo");

function SignIn({ onSignedIn, notice }: { onSignedIn: (s: Session) => void; notice: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const go = async () => {
    setBusy(true);
    setError("");
    try {
      onSignedIn(await signIn());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm">
        <CardContent className="space-y-5 p-6 text-center">
          <img src="/favicon.svg" alt="" className="mx-auto h-12 w-12" />
          <div>
            <h1 className="text-xl font-semibold">Danube Console</h1>
            <p className="mt-1 text-sm text-muted-foreground">Trials, plans and pauses for every school.</p>
          </div>
          {notice && <p className="rounded-lg bg-amber-100 p-2 text-sm text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">{notice}</p>}
          <Button className="w-full" onClick={go} disabled={busy || !GOOGLE_CLIENT_ID}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Sign in with Google
          </Button>
          {!GOOGLE_CLIENT_ID && (
            <p className="text-sm text-muted-foreground">Google sign-in isn't set up yet: add the OAuth client ID (see seller-console/README.md).</p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Use the Google account that owns the schools' Firebase projects. <a className="underline" href="?demo">Try the demo</a>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(() => (DEMO ? null : savedSession()));
  const [notice, setNotice] = useState("");

  // The token is read on every request, so a re-sign-in reaches the same backend.
  const backend: Backend | null = useMemo(() => {
    if (DEMO) return new DemoBackend();
    return session ? new GoogleBackend(() => session.token) : null;
  }, [session]);

  if (DEMO && backend) {
    return <Dashboard backend={backend} email="demo" onSignOut={() => (window.location.search = "")} onExpired={() => undefined} />;
  }

  if (!session || !backend) {
    return (
      <SignIn
        notice={notice}
        onSignedIn={(s) => {
          setNotice("");
          setSession(s);
        }}
      />
    );
  }

  return (
    <Dashboard
      backend={backend}
      email={session.email}
      onSignOut={() => {
        signOut(session);
        setSession(null);
      }}
      onExpired={() => {
        signOut(null);
        setSession(null);
        setNotice("Your sign-in expired after an hour. Please sign in again.");
      }}
    />
  );
}
