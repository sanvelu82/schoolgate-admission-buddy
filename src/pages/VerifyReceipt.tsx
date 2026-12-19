// Opened by the QR code on a fee receipt: /v/<code>.
// Signed-in office staff see the bill as it is in the school record; anyone else
// only sees "office use only" (and the server refuses them too).
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Loader2, Lock, RefreshCw, WifiOff, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useSchoolProfile } from "@/lib/schoolProfileService";
import { cn } from "@/lib/utils";
import {
  cleanReceiptCode, describeReceiptError, inr, receiptDateTime, showReceiptCode, verifyFeeReceipt,
  type FeeReceipt, type ReceiptChange, type VerifyResult,
} from "@/lib/feeReceiptService";

const TONES = {
  good: "bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-100 dark:border-emerald-900",
  warn: "bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/40 dark:text-amber-100 dark:border-amber-900",
  bad: "bg-red-50 text-red-900 border-red-200 dark:bg-red-950/40 dark:text-red-100 dark:border-red-900",
} as const;

const money = (n: number | null) => (n === null ? "-" : `₹${inr(n)}`);

function Banner({ tone, icon, title, children }: { tone: keyof typeof TONES; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className={cn("flex gap-3 rounded-xl border p-4", TONES[tone])} role="status">
      <span className="mt-0.5 shrink-0 [&>svg]:h-6 [&>svg]:w-6">{icon}</span>
      <div>
        <h1 className="text-lg font-semibold leading-snug">{title}</h1>
        <div className="mt-1 text-sm leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

function Fact({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("break-words font-semibold", strong ? "text-xl" : "text-sm")}>{value}</dd>
    </div>
  );
}

function BillDetails({ r }: { r: FeeReceipt }) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-4 p-4 sm:p-5">
        <div className="col-span-2"><Fact label="Student name" value={r.studentName} strong /></div>
        <Fact label="Amount paid" value={money(r.paid)} strong />
        <Fact label="Bill No" value={r.billNo} strong />
        <Fact label="Register No" value={r.regNo} />
        <Fact label="Class and section" value={r.classSection} />
        <Fact label="Date and time" value={receiptDateTime(r)} />
        <Fact label="Academic year" value={r.year} />
        <Fact label="Paid by" value={r.mode} />
        <Fact label="Received by" value={r.receivedBy} />
        {r.enteredOn && <Fact label="Entered in the system" value={r.enteredOn} />}
      </dl>
      <div className="overflow-x-auto border-t">
        <table className="w-full text-sm tabular-nums">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 text-left font-medium sm:px-5">Fee type</th>
              <th className="px-3 py-2 text-right font-medium">Due</th>
              <th className="px-4 py-2 text-right font-medium sm:px-5">Paid</th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((x, i) => (
              <tr key={i} className="border-t">
                <td className="px-4 py-2 sm:px-5">{x.name}</td>
                <td className="px-3 py-2 text-right">{money(x.due)}</td>
                <td className="px-4 py-2 text-right font-semibold sm:px-5">{money(x.paid)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t font-semibold">
              <td className="px-4 py-2 sm:px-5">Total</td>
              <td className="px-3 py-2 text-right">{money(r.due)}</td>
              <td className="px-4 py-2 text-right sm:px-5">{money(r.paid)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function Changes({ changes }: { changes: ReceiptChange[] }) {
  if (!changes.length) return null;
  return (
    <section className="rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="font-semibold">Changes made by the office</h2>
      <ul className="mt-2 space-y-3 text-sm">
        {changes.map((c, i) => (
          <li key={i}>
            <p className="font-medium">
              {c.action === "delete" ? "Deleted" : "Edited"}{c.by && ` by ${c.by}`}{c.when && `, ${c.when}`}
            </p>
            <p className="text-muted-foreground">
              Before this: {c.oldBillNo}, {money(c.oldPaid)} paid by {c.oldMode}, {c.oldDate}.{c.reason && ` Reason: ${c.reason}`}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Outcome({ result }: { result: VerifyResult }) {
  if (result.status === "unknown") {
    return (
      <Banner tone="bad" icon={<XCircle />} title="Not a school receipt">
        No bill has this code. Do not accept this receipt.
      </Banner>
    );
  }
  if (result.status === "deleted") {
    return (
      <>
        <Banner tone="bad" icon={<XCircle />} title="This bill was deleted">
          The receipt is no longer valid. {result.receipt ? "These were its details before it was deleted." : ""}
        </Banner>
        {result.receipt && <BillDetails r={result.receipt} />}
        <Changes changes={result.changes} />
      </>
    );
  }
  return (
    <>
      {result.changes.length ? (
        <Banner tone="warn" icon={<AlertTriangle />} title="Bill found, and it was edited">
          These are the details now. A receipt printed before the edit shows the older details listed below.
        </Banner>
      ) : (
        <Banner tone="good" icon={<CheckCircle2 />} title="Bill found in the school record">
          Compare the name, amount, date and bill number with the receipt. If anything is different, the receipt is fake.
        </Banner>
      )}
      <BillDetails r={result.receipt} />
      <Changes changes={result.changes} />
    </>
  );
}

function NoAccess({ code }: { code: string }) {
  return (
    <div className="rounded-xl border bg-card p-6 text-center sm:p-8">
      <Lock className="mx-auto h-9 w-9 text-muted-foreground" aria-hidden="true" />
      <h1 className="mt-4 text-xl font-semibold">You don't have access to see this page</h1>
      <p className="mt-2 text-sm text-muted-foreground">It is for office use only.</p>
      <Button asChild variant="outline" className="mt-6">
        <Link to={`/login?next=${encodeURIComponent(`/v/${code}`)}`}>Office login</Link>
      </Button>
    </div>
  );
}

const Busy = ({ text }: { text: string }) => (
  <div className="flex items-center justify-center gap-3 py-16 text-muted-foreground" role="status">
    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> {text}
  </div>
);

type State = { kind: "loading" } | { kind: "done"; result: VerifyResult } | { kind: "refused" } | { kind: "error"; message: string };

export default function VerifyReceipt() {
  const { code: raw = "" } = useParams();
  const code = cleanReceiptCode(raw);
  const { isAuthenticated, loading } = useAuth();
  const school = useSchoolProfile();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (loading || !isAuthenticated) return;
    if (!code) {
      setState({ kind: "done", result: { status: "unknown" } });
      return;
    }
    let current = true;
    setState({ kind: "loading" });
    verifyFeeReceipt(code)
      .then((result) => current && setState({ kind: "done", result }))
      .catch((err: { code?: string }) => {
        if (!current) return;
        const refused = err?.code === "functions/permission-denied" || err?.code === "functions/unauthenticated";
        setState(refused ? { kind: "refused" } : { kind: "error", message: describeReceiptError(err) });
      });
    return () => {
      current = false;
    };
  }, [code, loading, isAuthenticated, attempt]);

  let body: ReactNode;
  if (loading) body = <Busy text="Checking your login..." />;
  else if (!isAuthenticated || state.kind === "refused") body = <NoAccess code={code ?? ""} />;
  else if (state.kind === "loading") body = <Busy text="Looking up the bill..." />;
  else if (state.kind === "error") {
    body = (
      <>
        <Banner tone="warn" icon={<WifiOff />} title="Could not check this receipt">{state.message}</Banner>
        <Button onClick={retry} className="w-full"><RefreshCw className="mr-2 h-4 w-4" /> Try again</Button>
      </>
    );
  } else body = <Outcome result={state.result} />;

  const signedIn = !loading && isAuthenticated && state.kind !== "refused";
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          {school.logoUrl && <img src={school.logoUrl} alt="" className="h-10 w-10 object-contain" />}
          <div className="min-w-0">
            <p className="truncate font-semibold">{school.name}</p>
            <p className="text-xs text-muted-foreground">Fee receipt check</p>
          </div>
          {signedIn && code && <span className="ml-auto shrink-0 font-mono text-sm text-muted-foreground">{showReceiptCode(code)}</span>}
        </div>
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-4 py-6">
        {body}
        {signedIn && (
          <Button asChild variant="ghost" className="w-full">
            <Link to="/fees?tab=history">Open fee history</Link>
          </Button>
        )}
      </main>
    </div>
  );
}
