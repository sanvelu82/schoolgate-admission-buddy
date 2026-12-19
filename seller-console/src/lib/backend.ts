// Where the console's data comes from: your Firebase projects (real) or
// made-up schools for trying the screens (demo, ?demo in the address).
import { LEGACY_PROJECT_ID, normalizeSchoolProfile, type SchoolProfile } from "../../../functions/src/schoolProfileLogic";
import { normalizeLicense, toMillis, type LicenseRecord, type SellerContact } from "../../../functions/src/licenseLogic";
import { FirestoreRest, RestError, type Json } from "./firestoreRest";
import { planLicenseChange, type LicenseAction, type LicenseEventInput, type LicenseEventType } from "./consoleLogic";

export interface SchoolSummary {
  projectId: string;
  displayName: string;
  /** Has a School Profile or a license (or is SVV's own project). */
  isSchool: boolean;
  profile: SchoolProfile | null;
  license: LicenseRecord;
  licenseExists: boolean;
  /** Could not read this project (Firestore off, no access, …). */
  error: string | null;
}

export interface SchoolStats {
  students: number;
  staff: number;
  buses: number;
  lastAdminActivityMs: number | null;
}

export interface LicenseEvent extends LicenseEventInput {
  id: string;
  atMs: number;
  by: string;
}

export interface ActionContext {
  support: SellerContact;
  by: string;
  nowMs: number;
}

export interface Backend {
  readonly demo: boolean;
  listSchools(): Promise<SchoolSummary[]>;
  stats(projectId: string): Promise<SchoolStats>;
  events(projectId: string): Promise<LicenseEvent[]>;
  apply(school: SchoolSummary, action: LicenseAction, ctx: ActionContext): Promise<LicenseRecord>;
}

const LICENSE_PATH = "license/current";
const EVENTS_PATH = "license/current/events";

function eventFromDoc(id: string, d: Record<string, Json>): LicenseEvent {
  const num = (v: Json) => (typeof v === "number" ? v : null);
  return {
    id,
    type: String(d.type ?? "payment") as LicenseEventType,
    note: String(d.note ?? ""),
    amount: num(d.amount ?? null),
    reference: String(d.reference ?? ""),
    paidOnMs: toMillis(d.paidOn),
    months: num(d.months ?? null),
    endBeforeMs: toMillis(d.endBefore),
    endAfterMs: toMillis(d.endAfter),
    atMs: toMillis(d.at) ?? 0,
    by: String(d.by ?? ""),
  };
}

const dateOrNull = (ms: number | null) => (ms === null ? null : new Date(ms));

/** Runs `fn` over items with at most `limit` at a time. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

// ── Real: your Firebase projects ─────────────────────────────────────────────

export class GoogleBackend implements Backend {
  readonly demo = false;
  constructor(private readonly token: () => string) {}

  private fs(projectId: string) {
    return new FirestoreRest(projectId, this.token);
  }

  private async listProjects(): Promise<{ projectId: string; displayName: string }[]> {
    const projects: { projectId: string; displayName: string }[] = [];
    let pageToken = "";
    do {
      const url = `https://firebase.googleapis.com/v1beta1/projects?pageSize=100${pageToken ? `&pageToken=${pageToken}` : ""}`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${this.token()}` } });
      if (res.status === 401) throw new RestError("Your Google sign-in has expired. Please sign in again.", 401);
      if (!res.ok) throw new RestError(`Couldn't list your Firebase projects (${res.status}).`, res.status);
      const body = await res.json();
      for (const p of body.results ?? []) {
        if (p.state && p.state !== "ACTIVE") continue;
        projects.push({ projectId: p.projectId, displayName: p.displayName || p.projectId });
      }
      pageToken = body.nextPageToken ?? "";
    } while (pageToken);
    return projects;
  }

  async listSchools(): Promise<SchoolSummary[]> {
    const projects = await this.listProjects();
    return mapLimit(projects, 6, async ({ projectId, displayName }) => {
      const fs = this.fs(projectId);
      try {
        const [license, profile] = await Promise.all([fs.getDoc(LICENSE_PATH), fs.getDoc("app_settings/school")]);
        const isSchool = Boolean(license || profile) || projectId === LEGACY_PROJECT_ID;
        return {
          projectId,
          displayName,
          isSchool,
          profile: isSchool ? normalizeSchoolProfile(profile?.data ?? null, projectId) : null,
          license: normalizeLicense(license?.data ?? null, projectId),
          licenseExists: Boolean(license),
          error: null,
        };
      } catch (e) {
        if (e instanceof RestError && e.status === 401) throw e;
        return {
          projectId,
          displayName,
          isSchool: projectId === LEGACY_PROJECT_ID,
          profile: null,
          license: normalizeLicense(null, projectId),
          licenseExists: false,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    });
  }

  async stats(projectId: string): Promise<SchoolStats> {
    const fs = this.fs(projectId);
    const [students, staff, buses, devices] = await Promise.all([
      fs.count("students"),
      fs.count("staff"),
      fs.count("buses"),
      fs.latest("adminDevices", "lastActivityTime", 1).catch(() => []),
    ]);
    return { students, staff, buses, lastAdminActivityMs: devices[0] ? toMillis(devices[0].data.lastActivityTime) : null };
  }

  async events(projectId: string): Promise<LicenseEvent[]> {
    const docs = await this.fs(projectId).latest("events", "at", 50, LICENSE_PATH);
    return docs.map((d) => eventFromDoc(d.id, d.data));
  }

  async apply(school: SchoolSummary, action: LicenseAction, ctx: ActionContext): Promise<LicenseRecord> {
    const change = planLicenseChange(school.license, action, ctx.nowMs);
    const fs = this.fs(school.projectId);
    const now = new Date(ctx.nowMs);
    await fs.setFields(LICENSE_PATH, {
      plan: change.fields.plan,
      validUntil: dateOrNull(change.fields.validUntilMs),
      graceDays: change.fields.graceDays,
      paused: change.fields.paused,
      pauseReason: change.fields.pauseReason,
      support: { name: ctx.support.name, phone: ctx.support.phone, email: ctx.support.email },
      updatedAt: now,
      updatedBy: ctx.by,
    });
    for (const ev of change.events) {
      await fs.addDoc(EVENTS_PATH, {
        type: ev.type,
        note: ev.note,
        amount: ev.amount,
        reference: ev.reference,
        paidOn: dateOrNull(ev.paidOnMs),
        months: ev.months,
        endBefore: dateOrNull(ev.endBeforeMs),
        endAfter: dateOrNull(ev.endAfterMs),
        at: now,
        by: ctx.by,
      });
    }
    return { ...school.license, ...change.fields, support: ctx.support };
  }
}

// ── Demo: made-up schools, kept in memory ────────────────────────────────────

const DAY = 24 * 60 * 60 * 1000;

export class DemoBackend implements Backend {
  readonly demo = true;
  private schools: SchoolSummary[];
  private log = new Map<string, LicenseEvent[]>();

  constructor(nowMs = Date.now()) {
    const school = (projectId: string, name: string, short: string, raw: Record<string, Json> | null): SchoolSummary => ({
      projectId,
      displayName: `${name} (demo)`,
      isSchool: true,
      profile: { ...normalizeSchoolProfile({ name, shortName: short }, projectId) },
      license: normalizeLicense(raw, projectId),
      licenseExists: raw !== null,
      error: null,
    });
    this.schools = [
      school("demo-green-valley", "Green Valley School", "GREEN VALLEY", { plan: "paid", validUntil: new Date(nowMs + 240 * DAY) }),
      school("demo-river-side", "River Side Matric School", "RIVER SIDE", { plan: "trial", validUntil: new Date(nowMs + 9 * DAY) }),
      school("demo-sunrise", "Sunrise Public School", "SUNRISE", { plan: "paid", validUntil: new Date(nowMs - 3 * DAY) }),
      school("demo-lotus", "Lotus Academy", "LOTUS", { plan: "paid", validUntil: new Date(nowMs + 60 * DAY), paused: true, pauseReason: "Payment pending since March" }),
      school("demo-new-school", "Hill Top School", "HILL TOP", null),
    ];
    this.schools.push({
      projectId: "demo-personal-project",
      displayName: "My test project (demo)",
      isSchool: false,
      profile: null,
      license: normalizeLicense(null, "demo-personal-project"),
      licenseExists: false,
      error: null,
    });
    this.log.set("demo-green-valley", [
      { id: "e2", ...this.ev("plan_extended", "12 months"), months: 12, endAfterMs: nowMs + 240 * DAY, atMs: nowMs - 125 * DAY, by: "demo" },
      { id: "e1", ...this.ev("payment", ""), amount: 42000, reference: "UTR 4410 2231", paidOnMs: nowMs - 125 * DAY, atMs: nowMs - 125 * DAY, by: "demo" },
    ]);
  }

  private ev(type: LicenseEventType, note: string): LicenseEventInput {
    return { type, note, amount: null, reference: "", paidOnMs: null, months: null, endBeforeMs: null, endAfterMs: null };
  }

  async listSchools() {
    await new Promise((r) => setTimeout(r, 250));
    return this.schools.map((s) => ({ ...s }));
  }

  async stats(projectId: string): Promise<SchoolStats> {
    const seed = projectId.length * 37;
    return { students: 180 + seed * 3, staff: 18 + (seed % 20), buses: 3 + (seed % 7), lastAdminActivityMs: Date.now() - (seed % 50) * 3600_000 };
  }

  async events(projectId: string) {
    return [...(this.log.get(projectId) ?? [])];
  }

  async apply(school: SchoolSummary, action: LicenseAction, ctx: ActionContext) {
    const change = planLicenseChange(school.license, action, ctx.nowMs);
    const license = { ...school.license, ...change.fields, support: ctx.support };
    this.schools = this.schools.map((s) =>
      s.projectId === school.projectId ? { ...s, license, licenseExists: true, isSchool: true, profile: s.profile ?? normalizeSchoolProfile(null, s.projectId) } : s,
    );
    const list = this.log.get(school.projectId) ?? [];
    change.events.forEach((e, i) => list.unshift({ ...e, id: `${ctx.nowMs}-${i}`, atMs: ctx.nowMs, by: ctx.by }));
    this.log.set(school.projectId, list);
    return license;
  }
}
