// One dialog for every license button. The preview ("New end date: …") comes
// from planLicenseChange, the same function that does the real change, so what
// you see is what gets saved.
import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import type { LicenseRecord } from "../../../functions/src/licenseLogic";
import {
  dateInputToEndMs,
  formatDate,
  formatInr,
  msToDateInput,
  planLicenseChange,
  statusFor,
  type LicenseAction,
  type PaymentInput,
} from "../lib/consoleLogic";

export type ActionKind = LicenseAction["kind"];

interface Props {
  kind: ActionKind | null;
  schoolName: string;
  license: LicenseRecord;
  defaultTrialDays: number;
  nowMs: number;
  onClose: () => void;
  onApply: (action: LicenseAction) => Promise<void>;
}

const MONTH_CHOICES = [1, 3, 6, 12];

function PaymentFields({ value, onChange, idPrefix }: { value: PaymentForm; onChange: (v: PaymentForm) => void; idPrefix: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-amount`}>Amount received (₹)</Label>
        <Input
          id={`${idPrefix}-amount`}
          inputMode="numeric"
          placeholder="25000"
          value={value.amount}
          onChange={(e) => onChange({ ...value, amount: e.target.value.replace(/[^\d.]/g, "") })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-paidOn`}>Paid on</Label>
        <Input id={`${idPrefix}-paidOn`} type="date" value={value.paidOn} onChange={(e) => onChange({ ...value, paidOn: e.target.value })} />
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${idPrefix}-ref`}>Reference (UPI / UTR / cheque no.)</Label>
        <Input id={`${idPrefix}-ref`} placeholder="Optional" value={value.reference} onChange={(e) => onChange({ ...value, reference: e.target.value })} />
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${idPrefix}-note`}>Note</Label>
        <Input id={`${idPrefix}-note`} placeholder="Optional, e.g. 2027–28 yearly fee" value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} />
      </div>
    </div>
  );
}

interface PaymentForm {
  amount: string;
  paidOn: string;
  reference: string;
  note: string;
}

function toPayment(f: PaymentForm): PaymentInput {
  return {
    amount: Number(f.amount) || 0,
    reference: f.reference,
    note: f.note,
    paidOnMs: dateInputToEndMs(f.paidOn) ?? Date.now(),
  };
}

export function ActionDialog({ kind, schoolName, license, defaultTrialDays, nowMs, onClose, onApply }: Props) {
  const [trialDays, setTrialDays] = useState(String(defaultTrialDays));
  const [byDate, setByDate] = useState(false);
  const [months, setMonths] = useState("12");
  const [endDate, setEndDate] = useState("");
  const [withPayment, setWithPayment] = useState(true);
  const [payment, setPayment] = useState<PaymentForm>({ amount: "", paidOn: msToDateInput(nowMs), reference: "", note: "" });
  const [reason, setReason] = useState("");
  const [grace, setGrace] = useState(String(license.graceDays));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);

  // Fresh form each time a dialog opens.
  useEffect(() => {
    if (!kind) return;
    setTrialDays(String(defaultTrialDays));
    setByDate(false);
    setMonths("12");
    setEndDate(msToDateInput(license.validUntilMs && license.validUntilMs > nowMs ? license.validUntilMs : nowMs));
    setWithPayment(true);
    setPayment({ amount: "", paidOn: msToDateInput(nowMs), reference: "", note: "" });
    setReason("");
    setGrace(String(license.graceDays));
    setError("");
    setTried(false);
    setSaving(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  const action: LicenseAction | null = useMemo(() => {
    switch (kind) {
      case "trial":
        return { kind, days: Number(trialDays) };
      case "extend":
        return {
          kind,
          months: byDate ? null : Number(months),
          endDateMs: byDate ? dateInputToEndMs(endDate) ?? -1 : null,
          payment: withPayment ? toPayment(payment) : null,
        };
      case "payment":
        return { kind, payment: toPayment(payment) };
      case "pause":
        return { kind, reason };
      case "resume":
        return { kind };
      case "graceDays":
        return { kind, days: Number(grace) };
      default:
        return null;
    }
  }, [kind, trialDays, byDate, months, endDate, withPayment, payment, reason, grace]);

  // Validate with the real rules; the payment-inside-extend amount is checked here too.
  const preview = useMemo(() => {
    if (!action) return { error: "", change: null };
    try {
      const change = planLicenseChange(license, action, nowMs);
      const noAmount = action.kind === "extend" && action.payment !== null && !(action.payment.amount > 0);
      return { error: noAmount ? "Enter the amount received, or untick “Payment received”." : "", change };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e), change: null };
    }
  }, [action, license, nowMs]);

  const newEnd = preview.change?.fields.validUntilMs ?? null;
  const isPaid = license.plan === "paid";
  const status = statusFor(license, nowMs);

  const submit = async () => {
    setTried(true);
    if (!action || !preview.change || preview.error) return;
    setSaving(true);
    setError("");
    try {
      await onApply(action);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  const titles: Record<ActionKind, { title: string; button: string; description: string }> = {
    trial: {
      title: "Start free trial",
      button: "Start trial",
      description: "The school can use everything until the trial ends. Starting a trial also lifts a manual pause.",
    },
    extend: {
      title: isPaid ? "Extend paid plan" : "Start paid plan",
      button: isPaid ? "Extend plan" : "Start paid plan",
      description: !isPaid
        ? "The paid plan starts today (any trial days left are replaced)."
        : license.validUntilMs !== null && license.validUntilMs > nowMs
          ? "The months are added to the current end date, so renewing early loses nothing."
          : "The plan has ended, so the new period starts today.",
    },
    payment: { title: "Record a payment", button: "Save payment", description: "Adds the payment to this school's history. Dates don't change." },
    pause: {
      title: "Pause this school now",
      button: "Pause now",
      description: "The admin portal, the app and all notifications stop within about a minute, until you press Resume.",
    },
    resume: { title: "Resume this school?", button: "Resume", description: "Everything starts working again within about a minute." },
    graceDays: {
      title: "Grace days",
      button: "Save",
      description: "Days the school keeps working after the end date, with a red warning, before it pauses.",
    },
  };
  const copy = kind ? titles[kind] : null;
  const shownError = error || (tried ? preview.error : "");

  return (
    <Dialog open={kind !== null} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {copy && (
          <>
            <DialogHeader>
              <DialogTitle>{copy.title}</DialogTitle>
              <DialogDescription>
                <span className="font-medium text-foreground">{schoolName}</span> · {copy.description}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-1">
              {kind === "trial" && (
                <div className="space-y-1.5">
                  <Label htmlFor="trial-days">Trial length (days)</Label>
                  <Input id="trial-days" inputMode="numeric" value={trialDays} onChange={(e) => setTrialDays(e.target.value.replace(/\D/g, ""))} />
                </div>
              )}

              {kind === "extend" && (
                <>
                  <div role="radiogroup" aria-label="How to set the end" className="inline-flex rounded-lg bg-muted p-1 text-sm">
                    {[
                      { v: false, label: "Add months" },
                      { v: true, label: "Pick end date" },
                    ].map((o) => (
                      <button
                        key={o.label}
                        type="button"
                        role="radio"
                        aria-checked={byDate === o.v}
                        onClick={() => setByDate(o.v)}
                        className={cn("rounded-md px-3 py-1.5 font-medium transition-colors", byDate === o.v ? "bg-background shadow-sm" : "text-muted-foreground")}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>

                  {!byDate ? (
                    <div className="space-y-1.5">
                      <Label htmlFor="months">Months</Label>
                      <div className="flex flex-wrap items-center gap-2">
                        {MONTH_CHOICES.map((m) => (
                          <Button key={m} type="button" size="sm" variant={months === String(m) ? "default" : "outline"} onClick={() => setMonths(String(m))}>
                            {m === 12 ? "1 year" : `${m} mo`}
                          </Button>
                        ))}
                        <Input id="months" inputMode="numeric" className="w-20" value={months} onChange={(e) => setMonths(e.target.value.replace(/\D/g, ""))} />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label htmlFor="end-date">Plan ends on</Label>
                      <Input id="end-date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                    </div>
                  )}

                  <div className="space-y-3 rounded-lg border p-3">
                    <label className="flex items-center gap-2 text-sm font-medium">
                      <Checkbox checked={withPayment} onCheckedChange={(v) => setWithPayment(v === true)} />
                      Payment received
                    </label>
                    {withPayment && <PaymentFields idPrefix="ext" value={payment} onChange={setPayment} />}
                  </div>
                </>
              )}

              {kind === "payment" && <PaymentFields idPrefix="pay" value={payment} onChange={setPayment} />}

              {kind === "pause" && (
                <div className="space-y-1.5">
                  <Label htmlFor="reason">Reason (the school sees this)</Label>
                  <Textarea id="reason" rows={3} placeholder="e.g. Payment for 2027–28 is pending. Please call us." value={reason} onChange={(e) => setReason(e.target.value)} />
                </div>
              )}

              {kind === "resume" && status.reason === "expired" && (
                <p className="rounded-lg bg-amber-100 p-3 text-sm text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
                  The plan ended on {formatDate(license.validUntilMs)}, so the school stays paused until you extend the plan too.
                </p>
              )}

              {kind === "graceDays" && (
                <div className="space-y-1.5">
                  <Label htmlFor="grace">Grace days (0–60)</Label>
                  <Input id="grace" inputMode="numeric" value={grace} onChange={(e) => setGrace(e.target.value.replace(/\D/g, ""))} />
                </div>
              )}

              {(kind === "trial" || kind === "extend") && newEnd !== null && (
                <div className="rounded-lg bg-muted p-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Ends now</span>
                    <span>{formatDate(license.validUntilMs)}</span>
                  </div>
                  <div className="mt-1 flex justify-between gap-3 font-semibold">
                    <span>New end date</span>
                    <span>{formatDate(newEnd)}</span>
                  </div>
                  {kind === "extend" && withPayment && Number(payment.amount) > 0 && (
                    <div className="mt-1 flex justify-between gap-3 text-muted-foreground">
                      <span>Payment</span>
                      <span>{formatInr(Number(payment.amount))}</span>
                    </div>
                  )}
                  {kind === "extend" && license.paused && (
                    <p className="mt-2 text-amber-700 dark:text-amber-300">This school is paused by you. It stays paused until you press Resume.</p>
                  )}
                </div>
              )}

              {shownError && (
                <p role="alert" className="text-sm text-destructive">
                  {shownError}
                </p>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={onClose} disabled={saving}>
                Cancel
              </Button>
              <Button variant={kind === "pause" ? "destructive" : "default"} onClick={submit} disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {copy.button}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
