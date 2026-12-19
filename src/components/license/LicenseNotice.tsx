import { Mail, PauseCircle, Phone, TriangleAlert } from "lucide-react";
import { authService } from "@/lib/authService";
import { Button } from "@/components/ui/button";
import { adminBanner, pausedCopy, type LicenseRecord, type LicenseStatus } from "@/lib/licenseService";
import { useSchoolProfile } from "@/lib/schoolProfileService";
import { cn } from "@/lib/utils";

/** Yellow (ending soon) or red (ended, grace period) strip above every admin page. */
export function LicenseBanner({ status }: { status: LicenseStatus | null }) {
  const banner = status ? adminBanner(status) : null;
  if (!banner) return null;
  return (
    <div
      role="status"
      className={cn(
        "mb-4 flex items-start gap-3 rounded-xl border p-3 text-sm",
        banner.tone === "danger"
          ? "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200"
          : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200",
      )}
    >
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      <p>{banner.text}</p>
    </div>
  );
}

/** Full page shown instead of the admin portal while the school is paused. */
export function PausedScreen({ status, license }: { status: LicenseStatus; license: LicenseRecord | null }) {
  const school = useSchoolProfile();
  const copy = pausedCopy(status);
  const support = license?.support;
  const hasSupport = Boolean(support && (support.phone || support.email));

  return (
    <div className="app-backdrop flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border bg-card p-8 text-center shadow-lg">
        <img src={school.logoUrl} alt="" className="mx-auto mb-4 h-16 w-16 rounded-full object-contain" />
        <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{school.name}</p>
        <div className="mx-auto mt-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
          <PauseCircle className="h-8 w-8 text-muted-foreground" />
        </div>
        <h1 className="mt-4 text-2xl font-bold">{copy.title}</h1>
        <p className="mt-2 text-muted-foreground">{copy.text}</p>
        {license?.pauseReason && status.reason === "manual" && (
          <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-sm">{license.pauseReason}</p>
        )}

        {hasSupport && (
          <div className="mt-6 space-y-2 rounded-xl border p-4 text-left text-sm">
            <p className="font-semibold">{support!.name || "Support"}</p>
            {support!.phone && (
              <a href={`tel:${support!.phone.replace(/\s+/g, "")}`} className="flex items-center gap-2 text-primary hover:underline">
                <Phone className="h-4 w-4" /> {support!.phone}
              </a>
            )}
            {support!.email && (
              <a href={`mailto:${support!.email}`} className="flex items-center gap-2 text-primary hover:underline">
                <Mail className="h-4 w-4" /> {support!.email}
              </a>
            )}
          </div>
        )}

        <Button variant="outline" className="mt-6 w-full" onClick={() => {
            authService.logout();
            window.location.replace("/login");
          }}>
          Sign out
        </Button>
      </div>
    </div>
  );
}
