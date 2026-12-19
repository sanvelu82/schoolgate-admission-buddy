import { useCallback, useEffect, useState } from "react";
import { KeyRound, Search, Loader2, Lock, ShieldCheck, Copy, Check, History, User } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import {
  findAppAccount,
  formatExpiry,
  recentResets,
  resetAppPin,
  roleLabel,
  type AppAccount,
  type AppAccountRole,
  type ResetLogEntry,
  type ResetResult,
} from "@/lib/appPinService";
import { staffIdPrefix, useSchoolProfile } from "@/lib/schoolProfileService";

const ROLES: { key: AppAccountRole; label: string; hint: string }[] = [
  { key: "parent", label: "Parent", hint: "Parent's phone number (the login ID in the app)" },
  { key: "staff", label: "Teacher / Driver / Staff", hint: "Staff ID (like {staffId}) or phone number" },
];

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

const AppPinReset = () => {
  const { user } = useAuth();
  const school = useSchoolProfile();
  const [role, setRole] = useState<AppAccountRole>("parent");
  const [loginId, setLoginId] = useState("");
  const [searching, setSearching] = useState(false);
  const [account, setAccount] = useState<AppAccount | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [result, setResult] = useState<ResetResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [log, setLog] = useState<ResetLogEntry[] | null>(null);

  const loadLog = useCallback(() => {
    recentResets()
      .then(setLog)
      .catch(() => setLog([]));
  }, []);
  useEffect(loadLog, [loadLog]);

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginId.trim()) {
      toast.error("Enter the login ID or phone number");
      return;
    }
    setSearching(true);
    setAccount(null);
    setNotFound(false);
    setResult(null);
    try {
      const found = await findAppAccount(role, loginId);
      setAccount(found);
      setNotFound(!found);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSearching(false);
    }
  };

  const doReset = async () => {
    if (!account) return;
    setResetting(true);
    try {
      const r = await resetAppPin(account, user?.displayName || "School office");
      setResult(r);
      setCopied(false);
      setAccount({ ...account, hasOwnPin: false, locked: false, resetPendingUntilMs: r.expiresAtMs });
      toast.success("New one-time code created");
      loadLog();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setResetting(false);
      setConfirmOpen(false);
    }
  };

  const copyCode = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.code);
      setCopied(true);
    } catch {
      toast.error("Could not copy. Read the code out instead.");
    }
  };

  const hint = ROLES.find((r) => r.key === role)!.hint.replace("{staffId}", `${staffIdPrefix(school.idPrefix, "teacher")}03`);

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-3xl mx-auto w-full">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
          <KeyRound className="h-7 w-7 text-primary" /> Reset App PIN
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          When a parent, teacher or driver forgets their app PIN, give them a one-time code. It works for 24 hours, and
          they must choose a new PIN right after signing in.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Find the account</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={search} className="space-y-4">
            <div role="radiogroup" aria-label="Account type" className="flex flex-wrap gap-2">
              {ROLES.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  role="radio"
                  aria-checked={role === r.key}
                  onClick={() => {
                    setRole(r.key);
                    setAccount(null);
                    setNotFound(false);
                    setResult(null);
                  }}
                  className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
                    role === r.key
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder={hint}
                aria-label={hint}
                maxLength={64}
                autoComplete="off"
              />
              <Button type="submit" disabled={searching} className="gap-1.5 sm:w-32">
                {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Find
              </Button>
            </div>
          </form>

          {notFound && (
            <p className="mt-4 rounded-lg bg-muted px-4 py-3 text-sm text-muted-foreground">
              No {role === "parent" ? "parent" : "staff"} account found for “{loginId.trim()}”. Check the number or ID.
            </p>
          )}

          {account && (
            <div className="mt-4 rounded-xl border bg-muted/40 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <User className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-foreground truncate">{account.name || "(no name saved)"}</p>
                  <p className="text-sm text-muted-foreground">
                    {roleLabel(account)}
                    {account.phone ? ` · ${account.phone}` : ""}
                  </p>
                  {account.children.length > 0 && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      Children:{" "}
                      {account.children
                        .map((c) => `${c.name}${c.className ? ` (${c.className}${c.section ? ` ${c.section}` : ""})` : ""}`)
                        .join(", ")}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {account.locked && (
                  <Badge variant="destructive" className="gap-1">
                    <Lock className="h-3 w-3" /> Locked after wrong PINs
                  </Badge>
                )}
                {account.hasOwnPin && (
                  <Badge variant="secondary" className="gap-1">
                    <ShieldCheck className="h-3 w-3" /> Has set own PIN
                  </Badge>
                )}
                {account.resetPendingUntilMs > 0 && !result && (
                  <Badge variant="outline">Code already given, valid till {formatExpiry(account.resetPendingUntilMs)}</Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Confirm you are speaking to this person (for example, ask the child's name and class) before resetting.
              </p>
              <Button onClick={() => setConfirmOpen(true)} disabled={resetting} className="gap-1.5">
                <KeyRound className="h-4 w-4" /> Reset PIN
              </Button>
            </div>
          )}

          {result && (
            <div className="mt-4 rounded-xl border-2 border-primary/40 bg-primary/5 p-5 text-center space-y-2">
              <p className="text-sm text-muted-foreground">One-time code for {result.name || "this account"}</p>
              <p className="font-mono text-4xl font-bold tracking-[0.3em] text-foreground select-all">{result.code}</p>
              <p className="text-sm text-muted-foreground">Valid till {formatExpiry(result.expiresAtMs)}</p>
              <Button variant="outline" size="sm" onClick={copyCode} className="gap-1.5">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy"}
              </Button>
              <p className="text-xs text-muted-foreground pt-1">
                Tell them: open the app, enter their login ID and this code as the PIN, then choose a new PIN. This code
                is shown only once; reset again if it's lost.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <History className="h-4 w-4" /> Recent resets
          </CardTitle>
        </CardHeader>
        <CardContent>
          {log === null ? (
            <div className="space-y-2">
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-2/3" />
            </div>
          ) : log.length === 0 ? (
            <p className="text-sm text-muted-foreground">No PIN resets yet.</p>
          ) : (
            <ul className="divide-y text-sm">
              {log.map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
                  <span className="font-medium text-foreground">
                    {e.name || "(no name)"}{" "}
                    <span className="font-normal text-muted-foreground">
                      · {e.kind === "parents" ? "Parent" : e.kind === "drivers" ? "Driver" : "Staff"}
                    </span>
                  </span>
                  <span className="text-muted-foreground">
                    {e.atMs ? formatExpiry(e.atMs) : ""} · by {e.by}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset PIN for {account?.name || "this account"}?</AlertDialogTitle>
            <AlertDialogDescription>
              Their current PIN stops working right away and they are signed out of the app. You'll get a one-time code
              to give them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resetting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void doReset();
              }}
              disabled={resetting}
            >
              {resetting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Reset PIN"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AppPinReset;
