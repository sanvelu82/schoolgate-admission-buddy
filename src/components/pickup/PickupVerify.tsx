import { useState } from "react";
import { AlertTriangle, CheckCircle2, IdCard, KeyRound, Loader2, Lock, ShieldCheck, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { joinNames, pickupRefusalMessage, pickupTime, type PickupCodeAccepted, type PickupCodeRefused } from "@/lib/pickupCodeService";
import { cn } from "@/lib/utils";

/** The three steps of a pickup, shown along the top of the page. */
export function PickupSteps({ current }: { current: 1 | 2 | 3 }) {
  const steps = ["Scan student cards", "Parent card or passcode", "Confirm pickup"];
  return (
    <ol className="flex flex-col gap-2 sm:flex-row sm:gap-3">
      {steps.map((title, i) => {
        const n = i + 1;
        const done = n < current;
        const now = n === current;
        return (
          <li
            key={title}
            aria-current={now ? "step" : undefined}
            className={cn(
              "flex flex-1 items-center gap-3 rounded-2xl border px-4 py-3",
              now ? "border-primary bg-primary/10" : "border-border bg-card",
              !now && !done && "opacity-60",
            )}
          >
            <span
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                done ? "bg-emerald-600 text-white" : now ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              {done ? <CheckCircle2 className="h-5 w-5" aria-label="Done" /> : n}
            </span>
            <span className="font-semibold text-foreground">{title}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Step 2: scan the parent card (with the page's camera) or type the passcode. */
export function CheckParent({
  code, onCode, checking, refused, error, onRemove,
}: {
  code: string;
  onCode: (code: string) => void;
  checking: boolean;
  refused: PickupCodeRefused | null;
  error: string;
  onRemove: (studentIds: string[]) => void;
}) {
  const bad = Boolean(refused || error);
  return (
    <Card className="rounded-2xl">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <ShieldCheck className="h-5 w-5 text-primary" /> Check the parent
        </CardTitle>
        <CardDescription>Use one of these two.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-4 rounded-2xl border border-border bg-muted/50 p-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <IdCard className="h-6 w-6" />
          </div>
          <div>
            <p className="font-semibold">Scan the parent ID card</p>
            <p className="text-sm text-muted-foreground">The printed card, or the Parent ID in the parent's app.</p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs font-medium text-muted-foreground">
          <span className="h-px flex-1 bg-border" />OR<span className="h-px flex-1 bg-border" />
        </div>

        <div className={cn("rounded-2xl border p-4", bad ? "border-destructive/50" : "border-primary/50")}>
          <div className="mb-3 flex items-center gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <KeyRound className="h-6 w-6" />
            </div>
            <div>
              <p className="font-semibold">Type the 6-digit passcode</p>
              <p className="text-sm text-muted-foreground">The parent makes it in the app for a relative.</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <InputOTP maxLength={6} value={code} onChange={onCode} disabled={checking} pattern="^[0-9]*$" inputMode="numeric" autoComplete="off" aria-label="Pickup passcode">
              {[0, 3].map((start) => (
                <InputOTPGroup key={start} className="gap-1.5 sm:gap-2">
                  {[0, 1, 2].map((i) => (
                    <InputOTPSlot
                      key={i}
                      index={start + i}
                      className={cn(
                        "h-12 w-9 rounded-xl border bg-background text-2xl font-bold first:rounded-l-xl last:rounded-r-xl sm:h-14 sm:w-12",
                        bad && "border-destructive/60",
                      )}
                    />
                  ))}
                </InputOTPGroup>
              ))}
            </InputOTP>
            {checking && <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Checking" />}
          </div>
          {bad && (
            <div role="alert" className="mt-4 flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm font-medium text-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <span className="flex-1">{error || (refused && pickupRefusalMessage(refused))}</span>
              {refused?.reason === "other-child" && refused.coveredNames.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => onRemove(refused.studentIds)}>
                  Remove {joinNames(refused.names)}
                </Button>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/** Step 3 after a right passcode: the visitor must be the person the parent named. */
export function PasscodeAccepted({
  answer, childNames, saving, onConfirm, onStop,
}: {
  answer: PickupCodeAccepted;
  childNames: string[];
  saving: boolean;
  onConfirm: () => void;
  onStop: () => void;
}) {
  return (
    <Card className="rounded-2xl border-emerald-500/60">
      <CardHeader className="rounded-t-2xl bg-emerald-500/10 pb-4">
        <CardTitle className="flex items-center gap-2 text-lg text-emerald-700 dark:text-emerald-400">
          <ShieldCheck className="h-6 w-6" /> Passcode accepted
        </CardTitle>
        <CardDescription>
          Made by the parent at {pickupTime(answer.createdAtMs)} for {joinNames([...childNames, ...answer.notScanned])}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pt-5">
        <div className="rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4">
          <p className="text-sm font-medium text-amber-700 dark:text-amber-400">Ask the visitor's name. It must be:</p>
          <p className="mt-1 break-words text-2xl font-bold">
            {answer.visitorName} <span className="text-lg font-medium text-muted-foreground">({answer.relation})</span>
          </p>
        </div>
        {answer.notScanned.length > 0 && (
          <p className="rounded-xl border border-border bg-muted/50 p-3 text-sm">
            <b>{joinNames(answer.notScanned)}</b> can go with the same passcode but {answer.notScanned.length === 1 ? "was" : "were"} not scanned. Scan now if needed: the passcode works only once.
          </p>
        )}
        <Button onClick={onConfirm} disabled={saving} className="h-12 w-full gap-2 bg-emerald-600 text-base font-semibold text-white hover:bg-emerald-700">
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <ShieldCheck className="h-5 w-5" />} Name matches, confirm pickup
        </Button>
        <Button variant="outline" onClick={onStop} disabled={saving} className="h-11 w-full">
          Not this person, stop
        </Button>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Lock className="h-4 w-4" /> The passcode stops working after you confirm.
        </p>
      </CardContent>
    </Card>
  );
}

/** The school's own photos of both parents: the QR on a card can be copied, a face can't. */
export function ParentFaces({ parents }: { parents: { name: string; relation: string; photo?: string | null }[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {parents.map((p) => (
        <div key={p.relation} className="flex items-center gap-3">
          <Face photo={p.photo} name={p.name} />
          <div className="min-w-0">
            <p className="break-words font-semibold">{p.name || "Name not saved"}</p>
            <p className="text-sm text-muted-foreground">{p.relation}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function Face({ photo, name }: { photo?: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  return photo && !failed ? (
    <img src={photo} alt={name} onError={() => setFailed(true)} className="h-24 w-20 shrink-0 rounded-xl border border-border object-cover" />
  ) : (
    <div className="flex h-24 w-20 shrink-0 flex-col items-center justify-center rounded-xl bg-muted text-muted-foreground">
      <UserRound className="h-8 w-8" />
      <span className="text-[10px]">No photo</span>
    </div>
  );
}
