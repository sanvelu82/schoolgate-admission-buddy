import { useEffect, useRef, useState } from "react";
import { Loader2, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { authService } from "@/lib/authService";
import {
  checkBillNumberExists, confirmFeeBillChange, describeFeeError, requestFeeBillOtp,
  type FeeBill, type FeeBillChangeAction,
} from "@/lib/feeService";
import { billNumberKey, validateFeePayment } from "@/lib/feeBillLogic";

// Must match OTP_RESEND_COOLDOWN_MS in functions/src/feeLogic.ts.
const RESEND_COOLDOWN_S = 30;
/** Shown until the server says where the OTP went (older function deployments do not). */
const OTP_EMAIL_FALLBACK = "the school email";

interface Props {
  bill: FeeBill | null;
  action: FeeBillChangeAction | null;
  academicMax?: number;
  busMax?: number;
  onClose: () => void;
}

function formatBillNo(n: unknown) {
  return n === undefined || n === null || n === "" ? "N/A" : `BL-${String(n).padStart(4, "0")}`;
}

type NumberStatus = "same" | "checking" | "available" | "taken" | "error";

/** Is `value` a different bill number from the bill's current one? */
function isNewNumber(value: string, current: unknown): boolean {
  const key = billNumberKey(value);
  return !!key && key !== billNumberKey(current);
}

function currentActor(): string {
  const u = authService.getUser();
  return u ? `${u.displayName} (${u.email})` : "Unknown staff";
}

const FeeBillChangeDialog = ({ bill, action, academicMax, busMax, onClose }: Props) => {
  const open = !!bill && !!action;

  const [billNumber, setBillNumber] = useState("");
  const [billDate, setBillDate] = useState("");
  const [academicPaid, setAcademicPaid] = useState("");
  const [busPaid, setBusPaid] = useState("");
  const [paymentMode, setPaymentMode] = useState<FeeBill["paymentMode"]>("cash");
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState("");

  const [otpId, setOtpId] = useState<string | null>(null);
  const [otpSentTo, setOtpSentTo] = useState(OTP_EMAIL_FALLBACK);
  const [otp, setOtp] = useState("");
  const [deadline, setDeadline] = useState(0);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const busyRef = useRef(false);
  const [numberStatus, setNumberStatus] = useState<NumberStatus>("same");
  const numberCheckSeq = useRef(0);

  // Reset the form whenever a different bill / action is opened.
  useEffect(() => {
    if (!bill) return;
    setBillNumber(String(bill.billNumber ?? ""));
    setBillDate(bill.billDate || "");
    setAcademicPaid(String(Number(bill.academicPaid || 0)));
    setBusPaid(String(Number(bill.busPaid || 0)));
    setPaymentMode(bill.paymentMode || "cash");
    setNotes(bill.notes || "");
    setReason("");
    setOtpId(null);
    setOtp("");
    setDeadline(0);
    setResendAt(0);
  }, [bill, action]);

  // Check a changed bill number as staff type (the server checks again on save).
  useEffect(() => {
    if (!bill || action !== "edit") return;
    const seq = ++numberCheckSeq.current;
    if (!isNewNumber(billNumber, bill.billNumber)) {
      setNumberStatus("same");
      return;
    }
    setNumberStatus("checking");
    const t = window.setTimeout(async () => {
      try {
        const taken = await checkBillNumberExists(billNumber.trim());
        if (seq === numberCheckSeq.current) setNumberStatus(taken ? "taken" : "available");
      } catch {
        if (seq === numberCheckSeq.current) setNumberStatus("error");
      }
    }, 400);
    return () => window.clearTimeout(t);
  }, [billNumber, bill, action]);

  useEffect(() => {
    if (!otpId) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [otpId]);

  if (!bill || !action) return null;

  const secondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000));
  const expired = !!otpId && secondsLeft === 0;
  const resendIn = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const acNum = Number(academicPaid);
  const busNum = Number(busPaid);
  const total = (Number.isFinite(acNum) ? acNum : 0) + (Number.isFinite(busNum) ? busNum : 0);

  const capCheck =
    academicMax !== undefined || busMax !== undefined
      ? validateFeePayment({
          academicPaid: acNum,
          busPaid: busNum,
          academicBalance: academicMax ?? Number.POSITIVE_INFINITY,
          busBalance: busMax ?? Number.POSITIVE_INFINITY,
          allowZeroTotal: true,
        })
      : ({ ok: true } as const);
  const acCapError = !capCheck.ok ? capCheck.academicError : undefined;
  const busCapError = !capCheck.ok ? capCheck.busError : undefined;

  const validateEdit = (): string | null => {
    if (!billNumber.trim()) return "Bill number is required.";
    if (numberStatus === "taken") return `Bill number ${billNumber.trim()} is already used by another bill.`;
    if (numberStatus === "checking") return "Still checking the bill number. Please wait a moment.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(billDate)) return "Bill date is required.";
    if (!Number.isFinite(acNum) || acNum < 0 || !Number.isFinite(busNum) || busNum < 0) return "Amounts must be 0 or more.";
    if (!capCheck.ok) return capCheck.error;
    if (acNum + busNum <= 0) return "A bill must have a paid amount. Use Delete instead.";
    return null;
  };

  const handleSendOtp = async () => {
    if (busyRef.current) return;
    if (action === "edit") {
      const err = validateEdit();
      if (err) return toast.error(err);
    }
    busyRef.current = true;
    setSending(true);
    if (action === "edit" && isNewNumber(billNumber, bill.billNumber)) {
      try {
        if (await checkBillNumberExists(billNumber.trim())) {
          setNumberStatus("taken");
          toast.error(`Bill number ${billNumber.trim()} is already used by another bill.`);
          busyRef.current = false;
          setSending(false);
          return;
        }
      } catch {
        // The server checks again before saving, so carry on.
      }
    }
    // Start the countdown from the moment we ask, so the browser never shows
    // more time than the server allows.
    const startedAt = Date.now();
    try {
      const res = await requestFeeBillOtp(bill.id!, action, currentActor());
      setOtpId(res.otpId);
      setOtpSentTo(res.sentTo || OTP_EMAIL_FALLBACK);
      setOtp("");
      setDeadline(startedAt + res.ttlSeconds * 1000);
      setResendAt(startedAt + RESEND_COOLDOWN_S * 1000);
      setNow(Date.now());
      toast.success(`OTP sent to ${res.sentTo || OTP_EMAIL_FALLBACK}. Enter it within ${res.ttlSeconds} seconds.`);
    } catch (e) {
      toast.error(describeFeeError(e, "Could not send OTP. Please try again."));
    } finally {
      busyRef.current = false;
      setSending(false);
    }
  };

  const handleConfirm = async () => {
    if (busyRef.current || !otpId) return;
    if (otp.length !== 6) return toast.error("Enter the 6-digit OTP.");
    if (expired) return toast.error("OTP expired. Request a new one.");
    if (action === "edit") {
      const err = validateEdit();
      if (err) return toast.error(err);
    }
    busyRef.current = true;
    setConfirming(true);
    try {
      await confirmFeeBillChange({
        otpId,
        otp,
        billId: bill.id!,
        action,
        actor: currentActor(),
        reason: reason.trim(),
        changes: action === "edit"
          ? { billNumber: billNumber.trim(), billDate, academicPaid: acNum, busPaid: busNum, paymentMode, notes: notes.trim() }
          : undefined,
      });
      toast.success(action === "edit" ? "Bill updated. Balances recalculated." : "Bill deleted. Balances recalculated.");
      onClose();
    } catch (e) {
      const msg = describeFeeError(e, "Could not complete the change. Please try again.");
      toast.error(msg);
      if (/expired|already used|replaced|too many/i.test(msg)) {
        setOtpId(null);
        setOtp("");
      }
    } finally {
      busyRef.current = false;
      setConfirming(false);
    }
  };

  const busy = sending || confirming;
  const isEdit = action === "edit";
  const numberBlocked = isEdit && (numberStatus === "taken" || numberStatus === "checking");
  const editBlocked = numberBlocked || (isEdit && !capCheck.ok);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit bill" : "Delete bill"} {formatBillNo(bill.billNumber)}</DialogTitle>
          <DialogDescription>
            {bill.studentName} · {bill.regNo} · paid ₹{Number(bill.totalPaid || 0).toLocaleString("en-IN")}
          </DialogDescription>
        </DialogHeader>

        {isEdit ? (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Bill Number</Label>
              <Input
                value={billNumber}
                onChange={(e) => setBillNumber(e.target.value)}
                disabled={busy}
                aria-invalid={numberStatus === "taken"}
                className={numberStatus === "taken" ? "border-red-500 focus-visible:ring-red-500" : undefined}
              />
              {numberStatus === "checking" && <p className="text-xs text-muted-foreground">Checking bill number…</p>}
              {numberStatus === "taken" && <p className="text-xs font-medium text-red-600">Already used by another bill</p>}
              {numberStatus === "available" && <p className="text-xs text-emerald-700">Bill number is free</p>}
              {numberStatus === "error" && <p className="text-xs text-amber-700">Couldn't check now; it will be checked on save</p>}
            </div>
            <div className="space-y-1">
              <Label>Bill Date</Label>
              <Input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} disabled={busy} />
            </div>
            <div className="space-y-1">
              <Label>Academic Paid (₹)</Label>
              <Input
                type="number" min={0} max={academicMax}
                value={academicPaid}
                onChange={(e) => setAcademicPaid(e.target.value)}
                disabled={busy}
                aria-invalid={!!acCapError || undefined}
                className={acCapError ? "border-red-500 focus-visible:ring-red-500" : undefined}
              />
              {acCapError && <p className="text-xs font-medium text-red-600">{acCapError}</p>}
            </div>
            <div className="space-y-1">
              <Label>Bus Paid (₹)</Label>
              <Input
                type="number" min={0} max={busMax}
                value={busPaid}
                onChange={(e) => setBusPaid(e.target.value)}
                disabled={busy}
                aria-invalid={!!busCapError || undefined}
                className={busCapError ? "border-red-500 focus-visible:ring-red-500" : undefined}
              />
              {busCapError && <p className="text-xs font-medium text-red-600">{busCapError}</p>}
            </div>
            <div className="space-y-1">
              <Label>Payment Mode</Label>
              <Select value={paymentMode} onValueChange={(v) => setPaymentMode(v as FeeBill["paymentMode"])} disabled={busy}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="upi">UPI</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  <SelectItem value="bank-transfer">Bank Transfer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Total Paid</Label>
              <div className="h-10 flex items-center px-3 rounded-md border bg-muted/40 font-semibold">₹{total.toLocaleString("en-IN")}</div>
            </div>
            <div className="space-y-1 col-span-2">
              <Label>Notes</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} disabled={busy} />
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            The bill is removed from all totals and balances. A copy with its old values is kept in the audit log.
          </p>
        )}

        <div className="space-y-1">
          <Label>Reason (for the audit log)</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. wrong amount entered" disabled={busy} />
        </div>

        {otpId && (
          <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-1.5"><Mail className="h-4 w-4" /> OTP sent to {otpSentTo}</span>
              <span className={expired ? "font-semibold text-red-600" : secondsLeft <= 10 ? "font-semibold text-amber-600" : "text-muted-foreground"}>
                {expired ? "Expired" : `${secondsLeft}s left`}
              </span>
            </div>
            <InputOTP maxLength={6} value={otp} onChange={(v) => setOtp(v.replace(/\D/g, ""))} disabled={busy || expired} autoFocus>
              <InputOTPGroup>
                {[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} />)}
              </InputOTPGroup>
            </InputOTP>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          {!otpId ? (
            <Button onClick={handleSendOtp} disabled={busy || editBlocked} variant={isEdit ? "default" : "destructive"}>
              {sending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Mail className="h-4 w-4 mr-2" />}
              {sending ? "Sending OTP…" : "Send OTP"}
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={handleSendOtp} disabled={busy || resendIn > 0}>
                {sending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend OTP"}
              </Button>
              <Button onClick={handleConfirm} disabled={busy || expired || otp.length !== 6 || editBlocked} variant={isEdit ? "default" : "destructive"}>
                {confirming ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <ShieldCheck className="h-4 w-4 mr-2" />}
                {confirming ? "Verifying…" : isEdit ? "Verify & Save" : "Verify & Delete"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default FeeBillChangeDialog;
