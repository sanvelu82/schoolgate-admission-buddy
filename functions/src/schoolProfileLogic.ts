// School Profile: everything that makes this install "one school".
//
// Every school runs in its own Firebase project. The profile lives in one
// Firestore document (app_settings/school) and is read by the website, the
// Cloud Functions and the Flutter app. Admin usernames and the fee-OTP email
// are NOT here (anyone with the website can write Firestore today): they are
// Cloud Functions params in functions/.env.<projectId>.
//
// Shared by the website (src/lib/schoolProfileService.ts) and the functions
// (functions/src/schoolProfile.ts).

export const SCHOOL_PROFILE_COLLECTION = "app_settings";
export const SCHOOL_PROFILE_DOC_ID = "school";

/** Default distance from the school inside which bus stop alerts are paused. */
export const DEFAULT_CAMPUS_RADIUS_METERS = 400;

export interface SchoolLocation {
  lat: number;
  lng: number;
}

export interface SchoolProfile {
  /** Full name, e.g. "Sri Vinayaga Vidyalaya". */
  name: string;
  /** Short name shown big in the header, e.g. "SVV HI-TECH". */
  shortName: string;
  /** Second line under the short name in the header. */
  tagline: string;
  /** Name of the parent / staff phone app, e.g. "SVV eCampus". */
  appName: string;
  /** Logo URL: a site path ("/school-logo.png") or an https URL. */
  logoUrl: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  /**
   * Start of every generated ID (2–6 letters/digits). Parents get <prefix>P0001,
   * teachers <prefix>F01, drivers <prefix>D01, stops <prefix>SP001, routes <prefix>R001.
   * Changing it later does not rename existing IDs, so it is locked after setup.
   */
  idPrefix: string;
  /** School gate. Used to pause stop alerts while buses are at school and to detect "reached school" scans. */
  location: SchoolLocation | null;
  campusRadiusMeters: number;
  /** Bus stop document id of the school itself (never sends a stop alert). Optional. */
  schoolStopId: string;
}

/** The first school's Firebase project. Only this project falls back to the SVV profile. */
export const LEGACY_PROJECT_ID = "agenticai-recuitment";

/** Values that were hard-coded before the School Profile existed. */
export const LEGACY_SVV_PROFILE: SchoolProfile = Object.freeze({
  name: "Sri Vinayaga Vidyalaya",
  shortName: "SVV HI-TECH",
  tagline: "Sri Vinayaga Vidyalaya School",
  appName: "SVV eCampus",
  logoUrl: "/school-logo.png",
  contactEmail: "svvhitech2014@gmail.com",
  contactPhone: "+91 9942127827",
  address: "",
  idPrefix: "SVV",
  location: Object.freeze({ lat: 12.325779, lng: 78.046003 }),
  campusRadiusMeters: DEFAULT_CAMPUS_RADIUS_METERS,
  schoolStopId: "SVVSP035",
}) as SchoolProfile;

/** What a brand-new school project shows until the profile is saved. */
export const BLANK_PROFILE: SchoolProfile = Object.freeze({
  name: "Your School",
  shortName: "YOUR SCHOOL",
  tagline: "School Management",
  appName: "School App",
  logoUrl: "/school-logo.png",
  contactEmail: "",
  contactPhone: "",
  address: "",
  idPrefix: "SCH",
  location: null,
  campusRadiusMeters: DEFAULT_CAMPUS_RADIUS_METERS,
  schoolStopId: "",
}) as SchoolProfile;

export function defaultProfileFor(projectId: string | null | undefined): SchoolProfile {
  return projectId === LEGACY_PROJECT_ID ? LEGACY_SVV_PROFILE : BLANK_PROFILE;
}

/**
 * Emergency Pickup, the Parent ID in the app and pickup passcodes are for Sri Vinayaga
 * Vidyalaya only (owner's decision). Goes by the Firebase project, so no setting on the
 * website can switch it on. Same check in the app: SchoolProfile.hasPickup.
 */
export function hasPickup(projectId: string | null | undefined): boolean {
  return projectId === LEGACY_PROJECT_ID;
}

const ID_PREFIX_RE = /^[A-Z0-9]{2,6}$/;

export function cleanIdPrefix(value: unknown): string {
  return String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

export function isValidIdPrefix(value: string): boolean {
  return ID_PREFIX_RE.test(value);
}

function str(value: unknown, fallback: string, max = 200): string {
  if (typeof value !== "string") return fallback;
  const t = value.trim();
  return t ? t.slice(0, max) : fallback;
}

function readLocation(value: unknown, fallback: SchoolLocation | null): SchoolLocation | null {
  if (value === null) return null;
  if (!value || typeof value !== "object") return fallback;
  const v = value as Record<string, unknown>;
  const lat = Number(v.lat ?? v.latitude);
  const lng = Number(v.lng ?? v.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return fallback;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return fallback;
  return { lat, lng };
}

/**
 * Stored document (any shape, possibly missing) → complete profile.
 * Missing or bad fields fall back to the project's default.
 */
export function normalizeSchoolProfile(raw: unknown, projectId: string | null | undefined): SchoolProfile {
  const base = defaultProfileFor(projectId);
  if (!raw || typeof raw !== "object") return { ...base };
  const r = raw as Record<string, unknown>;
  const prefix = cleanIdPrefix(r.idPrefix);
  const radius = Number(r.campusRadiusMeters);
  return {
    name: str(r.name, base.name),
    shortName: str(r.shortName, base.shortName, 40),
    tagline: str(r.tagline, base.tagline, 80),
    appName: str(r.appName, base.appName, 40),
    logoUrl: str(r.logoUrl, base.logoUrl, 500),
    // Empty string is a valid "not shown" value for contact fields.
    contactEmail: typeof r.contactEmail === "string" ? r.contactEmail.trim().slice(0, 120) : base.contactEmail,
    contactPhone: typeof r.contactPhone === "string" ? r.contactPhone.trim().slice(0, 40) : base.contactPhone,
    address: typeof r.address === "string" ? r.address.trim().slice(0, 300) : base.address,
    idPrefix: isValidIdPrefix(prefix) ? prefix : base.idPrefix,
    location: "location" in r ? readLocation(r.location, base.location) : base.location,
    campusRadiusMeters:
      Number.isFinite(radius) && radius >= 50 && radius <= 3000 ? Math.round(radius) : base.campusRadiusMeters,
    schoolStopId: typeof r.schoolStopId === "string" ? r.schoolStopId.trim().slice(0, 60) : base.schoolStopId,
  };
}

/** Problems that stop the School Settings form from saving. Empty list = OK. */
export function validateSchoolProfile(p: SchoolProfile): string[] {
  const errors: string[] = [];
  if (!p.name.trim()) errors.push("School name is required.");
  if (!p.shortName.trim()) errors.push("Short name is required.");
  if (!isValidIdPrefix(p.idPrefix)) errors.push("ID prefix must be 2 to 6 letters or digits.");
  if (p.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.contactEmail)) errors.push("Contact email is not valid.");
  if (p.location && (Math.abs(p.location.lat) > 90 || Math.abs(p.location.lng) > 180)) {
    errors.push("School location is not valid.");
  }
  if (!(p.campusRadiusMeters >= 50 && p.campusRadiusMeters <= 3000)) {
    errors.push("Campus radius must be between 50 and 3000 metres.");
  }
  return errors;
}

// ── Generated IDs ────────────────────────────────────────────────────────────

export type StaffIdRole = "teacher" | "support" | "transport_admin" | "driver" | string;

export const parentIdPrefix = (idPrefix: string) => `${idPrefix}P`;
export const stopIdPrefix = (idPrefix: string) => `${idPrefix}SP`;
export const routeIdPrefix = (idPrefix: string) => `${idPrefix}R`;

/** Teachers/support → F, transport admin → T, driver → D, anyone else → S. */
export function staffIdPrefix(idPrefix: string, role: StaffIdRole | undefined): string {
  if (role === "teacher" || role === "support") return `${idPrefix}F`;
  if (role === "transport_admin") return `${idPrefix}T`;
  if (role === "driver") return `${idPrefix}D`;
  return `${idPrefix}S`;
}

/** "SVVP0042" with prefix "SVVP" → 42; anything else → 0. */
export function parseIdSerial(id: unknown, fullPrefix: string): number {
  if (typeof id !== "string") return 0;
  const value = id.trim().toUpperCase();
  const prefix = fullPrefix.toUpperCase();
  if (!value.startsWith(prefix)) return 0;
  const rest = value.slice(prefix.length);
  return /^\d+$/.test(rest) ? Number(rest) : 0;
}

export function formatId(fullPrefix: string, serial: number, digits: number): string {
  return `${fullPrefix}${String(serial).padStart(digits, "0")}`;
}

// ── Small helpers ────────────────────────────────────────────────────────────

const lettersOnly = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The school's own bus stop never gets an arrival alert: matched by the profile's
 * schoolStopId, or by a stop name containing the short name ("SVV HI TECH SCHOOL"
 * contains "SVV HI-TECH" once spaces and dashes are ignored).
 */
export function isSchoolStopFor(
  stop: { id: string; name?: string | null },
  profile: Pick<SchoolProfile, "schoolStopId" | "shortName">,
): boolean {
  if (profile.schoolStopId && stop.id.toLowerCase() === profile.schoolStopId.toLowerCase()) return true;
  const short = lettersOnly(profile.shortName);
  return short.length >= 3 && lettersOnly(stop.name ?? "").includes(short);
}

/** "svvhitech2014@gmail.com" → "svvh…@gmail.com" (for "OTP sent to …"). */
export function maskEmail(email: string): string {
  const [user, domain] = email.trim().split("@");
  if (!user || !domain) return "the school email";
  return `${user.slice(0, Math.min(4, Math.max(1, user.length - 1)))}…@${domain}`;
}

/** Text initials for a logo placeholder: "Sri Vinayaga Vidyalaya" → "SV". */
export function schoolInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? "S").slice(0, 2)).toUpperCase();
}
