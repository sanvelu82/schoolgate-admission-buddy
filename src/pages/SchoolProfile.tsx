import { useEffect, useRef, useState, type ReactNode } from "react";
import { Building2, ImageUp, Loader2, Lock, MapPin, Save, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { uploadToCloudinary } from "@/lib/firestoreService";
import { subscribeStops, type BusStop } from "@/lib/transportService";
import {
  cleanIdPrefix, parentIdPrefix, routeIdPrefix, saveSchoolProfile, schoolInitials, staffIdPrefix, stopIdPrefix,
  useSchoolProfileState, validateSchoolProfile, type SchoolProfile as Profile,
} from "@/lib/schoolProfileService";

const NO_STOP = "__none__";
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/** "12.325779, 78.046003" (as copied from Google Maps) → { lat, lng }. */
function parseLatLng(text: string): { lat: number; lng: number } | null | "invalid" {
  const t = text.trim();
  if (!t) return null;
  const m = t.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return "invalid";
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return "invalid";
  return { lat, lng };
}

const formatLatLng = (l: Profile["location"]) => (l ? `${l.lat.toFixed(6)}, ${l.lng.toFixed(6)}` : "");

function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * School Profile: name, logo, contact, ID prefix and school location.
 * One Firestore document (app_settings/school) read by the website, the
 * Cloud Functions and the phone app.
 */
const SchoolProfile = () => {
  const { user } = useAuth();
  const { profile, loaded, saved } = useSchoolProfileState();
  const [form, setForm] = useState<Profile>(profile);
  const [locationText, setLocationText] = useState(formatLatLng(profile.location));
  const [stops, setStops] = useState<BusStop[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Fill the form once Firestore answers (and again after a save).
  useEffect(() => {
    if (!loaded) return;
    setForm(profile);
    setLocationText(formatLatLng(profile.location));
  }, [loaded, profile]);

  useEffect(() => subscribeStops(setStops), []);

  const set = <K extends keyof Profile>(key: K, value: Profile[K]) => setForm((f) => ({ ...f, [key]: value }));

  const parsedLocation = parseLatLng(locationText);
  const draft: Profile = { ...form, location: parsedLocation === "invalid" ? form.location : parsedLocation };
  const errors = [
    ...validateSchoolProfile(draft),
    ...(parsedLocation === "invalid" ? ["School location must look like 12.325779, 78.046003"] : []),
  ];
  const prefixLocked = saved;
  const dirty = JSON.stringify(draft) !== JSON.stringify(profile);

  const onLogoFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Please choose an image file (PNG or JPG).");
    if (file.size > MAX_LOGO_BYTES) return toast.error("Logo must be smaller than 2 MB.");
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(r.error);
        r.readAsDataURL(file);
      });
      const url = await uploadToCloudinary(dataUrl, `school_logo_${Date.now()}`, "schoolgate/school");
      set("logoUrl", url);
      toast.success("Logo uploaded. Press Save to use it.");
    } catch (e) {
      console.error(e);
      toast.error("Logo upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const useDeviceLocation = () => {
    if (!navigator.geolocation) return toast.error("This browser can't share its location.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationText(`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`);
        setLocating(false);
        toast.success("Location filled in. Only do this while standing at the school gate.");
      },
      () => {
        setLocating(false);
        toast.error("Couldn't get the location. Allow location access, or paste it from Google Maps.");
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const doSave = async () => {
    setConfirmOpen(false);
    setSaving(true);
    try {
      await saveSchoolProfile(draft, user?.email ?? undefined);
      toast.success("School profile saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the school profile");
    } finally {
      setSaving(false);
    }
  };

  const onSave = () => {
    if (errors.length) return toast.error(errors[0]);
    // The prefix is locked after the first save: ask before locking it in.
    if (!saved) return setConfirmOpen(true);
    void doSave();
  };

  if (!loaded) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const p = draft.idPrefix || "XXX";

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Building2 className="h-6 w-6 text-primary" /> School Profile
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your school's name, logo and details. They appear on the website, in the phone app and in notifications.
        </p>
      </div>

      {!saved && (
        <div className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            This profile has not been saved yet, so the built-in values are shown. Check every field and press{" "}
            <strong>Save</strong>.
          </p>
        </div>
      )}

      {/* Identity */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Name and logo</CardTitle>
          <CardDescription>Shown in the header, on the login page and in the phone app.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border bg-muted">
              {form.logoUrl ? (
                <img src={form.logoUrl} alt="School logo preview" className="h-full w-full object-contain" />
              ) : (
                <span className="text-2xl font-bold text-muted-foreground">{schoolInitials(form.name)}</span>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => onLogoFile(e.target.files?.[0])} />
              <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImageUp className="mr-2 h-4 w-4" />}
                {uploading ? "Uploading…" : "Upload logo"}
              </Button>
              <p className="text-xs text-muted-foreground">Square PNG with a clear background works best. Up to 2 MB.</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full school name *" htmlFor="sp-name" hint="For example: Sri Vinayaga Vidyalaya">
              <Input id="sp-name" value={form.name} maxLength={200} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <Field label="Short name *" htmlFor="sp-short" hint="Big text in the header, e.g. SVV HI-TECH">
              <Input id="sp-short" value={form.shortName} maxLength={40} onChange={(e) => set("shortName", e.target.value)} />
            </Field>
            <Field label="Header second line" htmlFor="sp-tagline" hint="Small text under the short name">
              <Input id="sp-tagline" value={form.tagline} maxLength={80} onChange={(e) => set("tagline", e.target.value)} />
            </Field>
            <Field label="Phone app name" htmlFor="sp-app" hint="Name parents see on notifications, e.g. SVV eCampus">
              <Input id="sp-app" value={form.appName} maxLength={40} onChange={(e) => set("appName", e.target.value)} />
            </Field>
          </div>
        </CardContent>
      </Card>

      {/* Contact */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Contact</CardTitle>
          <CardDescription>Shown on the "Forgot password" page. Leave a field empty to hide it.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Email" htmlFor="sp-email">
            <Input id="sp-email" type="email" value={form.contactEmail} maxLength={120} onChange={(e) => set("contactEmail", e.target.value)} />
          </Field>
          <Field label="Phone" htmlFor="sp-phone">
            <Input id="sp-phone" type="tel" value={form.contactPhone} maxLength={40} onChange={(e) => set("contactPhone", e.target.value)} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Address" htmlFor="sp-address">
              <Input id="sp-address" value={form.address} maxLength={300} onChange={(e) => set("address", e.target.value)} />
            </Field>
          </div>
        </CardContent>
      </Card>

      {/* IDs */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            ID prefix {prefixLocked && <Lock className="h-4 w-4 text-muted-foreground" aria-label="Locked" />}
          </CardTitle>
          <CardDescription>Every new parent, staff, stop and route ID starts with this.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field
            label="Prefix (2–6 letters or digits)"
            htmlFor="sp-prefix"
            hint={
              prefixLocked
                ? "Locked: existing IDs already use it. Contact support to change it."
                : "Choose carefully. It is locked after you save, because old IDs are not renamed."
            }
          >
            <Input
              id="sp-prefix"
              className="max-w-[12rem] font-mono uppercase"
              value={form.idPrefix}
              disabled={prefixLocked}
              onChange={(e) => set("idPrefix", cleanIdPrefix(e.target.value))}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
            {[
              ["Parent", `${parentIdPrefix(p)}0001`],
              ["Teacher", `${staffIdPrefix(p, "teacher")}01`],
              ["Driver", `${staffIdPrefix(p, "driver")}01`],
              ["Stop", `${stopIdPrefix(p)}001`],
              ["Route", `${routeIdPrefix(p)}001`],
            ].map(([label, example]) => (
              <div key={label} className="rounded-md bg-muted px-3 py-2">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="font-mono font-semibold">{example}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Location */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">School location</CardTitle>
          <CardDescription>
            Used for bus tracking: stop alerts pause while a bus is at school, and the "reached school" message
            uses it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field
            label="School gate (latitude, longitude)"
            htmlFor="sp-loc"
            hint="In Google Maps, long-press the school gate and copy the numbers shown."
          >
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="sp-loc"
                className="font-mono"
                placeholder="12.325779, 78.046003"
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                aria-invalid={parsedLocation === "invalid"}
              />
              <Button type="button" variant="outline" onClick={useDeviceLocation} disabled={locating} className="shrink-0">
                {locating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MapPin className="mr-2 h-4 w-4" />}
                Use this device
              </Button>
            </div>
          </Field>
          {parsedLocation && parsedLocation !== "invalid" && (
            <a
              href={`https://www.google.com/maps?q=${parsedLocation.lat},${parsedLocation.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-sm text-primary underline-offset-4 hover:underline"
            >
              Check this point on Google Maps ↗
            </a>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Campus radius (metres)" htmlFor="sp-radius" hint="Stop alerts pause inside this distance. Usually 300–500.">
              <Input
                id="sp-radius"
                type="number"
                min={50}
                max={3000}
                step={10}
                value={form.campusRadiusMeters}
                onChange={(e) => set("campusRadiusMeters", Number(e.target.value))}
              />
            </Field>
            <Field label="School's own bus stop" hint="This stop never sends an arrival alert.">
              <Select value={form.schoolStopId || NO_STOP} onValueChange={(v) => set("schoolStopId", v === NO_STOP ? "" : v)}>
                <SelectTrigger aria-label="School's own bus stop">
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_STOP}>None</SelectItem>
                  {form.schoolStopId && !stops.some((s) => s.id === form.schoolStopId) && (
                    <SelectItem value={form.schoolStopId}>{form.schoolStopId}</SelectItem>
                  )}
                  {[...stops]
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((s) => (
                      <SelectItem key={s.id} value={s.id!}>
                        {s.name} ({s.id})
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        </CardContent>
      </Card>

      {/* Sticky save bar */}
      <div className="sticky bottom-0 z-30 -mx-4 border-t bg-background/95 backdrop-blur sm:-mx-6">
        <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <p className="truncate text-sm text-muted-foreground">
            {errors.length ? <span className="text-red-600">{errors[0]}</span> : dirty || !saved ? "Unsaved changes" : "All changes saved"}
          </p>
          <Button onClick={onSave} disabled={saving || uploading || (!dirty && saved)}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Save
          </Button>
        </div>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save and lock the ID prefix "{draft.idPrefix}"?</AlertDialogTitle>
            <AlertDialogDescription>
              New parents will get IDs like {parentIdPrefix(draft.idPrefix)}0001 and teachers {staffIdPrefix(draft.idPrefix, "teacher")}01.
              After saving, the prefix can't be changed here.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={doSave}>Save</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default SchoolProfile;
