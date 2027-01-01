export const FESTIVAL_EFFECT_TYPES = [
  "confetti",
  "fireworks",
  "petals",
  "snow",
  "tricolor",
  "balloons",
  "stars",
  "none",
] as const;

export type FestivalEffectType = (typeof FESTIVAL_EFFECT_TYPES)[number];
export type FestivalPlacement = "banner" | "popup" | "both";
export type FestivalAudience = "all" | "parents" | "staff";
export type FestivalLifecycleStatus = "active" | "upcoming" | "ended" | "disabled";

export interface FestivalItem {
  id: string;
  title: string;
  message: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  enabled: boolean;
  effectType: FestivalEffectType;
  colors: string[];
  accentColor?: string;
  placement: FestivalPlacement;
  audience: FestivalAudience;
  lottieUrl: string;
  lottieJson: string;
  stickerUrl: string;
}

export interface FestivalConfig {
  birthdayEnabled: boolean;
  items: FestivalItem[];
}

export const EMPTY_FESTIVAL_CONFIG: FestivalConfig = {
  birthdayEnabled: true,
  items: [],
};

export const MAX_INLINE_LOTTIE_BYTES = 80 * 1024; // 80 KB inline safety limit

export const DEFAULT_COLORS_BY_EFFECT: Record<FestivalEffectType, string[]> = {
  tricolor: ["#FF9933", "#FFFFFF", "#138808", "#000080"],
  snow: ["#E0F2FE", "#BAE6FD", "#FFFFFF", "#38BDF8"],
  petals: ["#F59E0B", "#EF4444", "#EC4899", "#FDE047"],
  fireworks: ["#F59E0B", "#EC4899", "#8B5CF6", "#06B6D4"],
  balloons: ["#EF4444", "#F59E0B", "#10B981", "#3B82F6"],
  stars: ["#FBBF24", "#FDE047", "#38BDF8", "#A855F7"],
  confetti: ["#6E5DEF", "#F59E0B", "#10B981", "#EC4899"],
  none: ["#6E5DEF"],
};

export interface FestivalPreset {
  key: string;
  label: string;
  title: string;
  message: string;
  effectType: FestivalEffectType;
  colors: string[];
  accentColor: string;
  audience: FestivalAudience;
  placement: FestivalPlacement;
  fixedMonth?: number; // 1-12
  fixedDay?: number;   // 1-31
  durationDays?: number;
}

export const FESTIVAL_PRESETS: FestivalPreset[] = [
  {
    key: "pongal",
    label: "Pongal",
    title: "Happy Pongal!",
    message: "Wishing our school families joy, abundance, and a bright harvest season.",
    effectType: "petals",
    colors: ["#F59E0B", "#16A34A", "#FACC15", "#EA580C"],
    accentColor: "#D97706",
    audience: "all",
    placement: "both",
    fixedMonth: 1,
    fixedDay: 14,
    durationDays: 3,
  },
  {
    key: "diwali",
    label: "Diwali",
    title: "Happy Diwali!",
    message: "May the festival of lights fill every home with warmth, peace, and happiness.",
    effectType: "fireworks",
    colors: ["#F59E0B", "#EF4444", "#EC4899", "#FDE047"],
    accentColor: "#EA580C",
    audience: "all",
    placement: "both",
  },
  {
    key: "republic-day",
    label: "Republic Day",
    title: "Happy Republic Day!",
    message: "Saluting the spirit of unity, constitutional pride, and young learners.",
    effectType: "tricolor",
    colors: ["#FF9933", "#FFFFFF", "#138808", "#000080"],
    accentColor: "#EA580C",
    audience: "all",
    placement: "both",
    fixedMonth: 1,
    fixedDay: 26,
    durationDays: 1,
  },
  {
    key: "independence-day",
    label: "Independence Day",
    title: "Happy Independence Day!",
    message: "Celebrating freedom, pride, and bright futures for every student.",
    effectType: "tricolor",
    colors: ["#FF9933", "#FFFFFF", "#138808", "#000080"],
    accentColor: "#15803D",
    audience: "all",
    placement: "both",
    fixedMonth: 8,
    fixedDay: 15,
    durationDays: 1,
  },
  {
    key: "christmas",
    label: "Christmas",
    title: "Merry Christmas!",
    message: "Warm holiday wishes of kindness, joy, and peace to students and families.",
    effectType: "snow",
    colors: ["#E0F2FE", "#BAE6FD", "#FFFFFF", "#DC2626"],
    accentColor: "#DC2626",
    audience: "all",
    placement: "both",
    fixedMonth: 12,
    fixedDay: 25,
    durationDays: 1,
  },
  {
    key: "eid",
    label: "Eid",
    title: "Eid Mubarak!",
    message: "Wishing peace, gratitude, and joyful togetherness to all families.",
    effectType: "stars",
    colors: ["#FBBF24", "#10B981", "#FDE047", "#38BDF8"],
    accentColor: "#059669",
    audience: "all",
    placement: "both",
  },
  {
    key: "teachers-day",
    label: "Teachers' Day",
    title: "Happy Teachers' Day!",
    message: "Thank you for inspiring curiosity, character, and confidence every day.",
    effectType: "petals",
    colors: ["#6E5DEF", "#EC4899", "#F59E0B", "#10B981"],
    accentColor: "#6E5DEF",
    audience: "staff",
    placement: "both",
    fixedMonth: 9,
    fixedDay: 5,
    durationDays: 1,
  },
  {
    key: "childrens-day",
    label: "Children's Day",
    title: "Happy Children's Day!",
    message: "Celebrating every student's wonder, laughter, and limitless curiosity!",
    effectType: "balloons",
    colors: ["#EF4444", "#F59E0B", "#10B981", "#3B82F6"],
    accentColor: "#2563EB",
    audience: "all",
    placement: "both",
    fixedMonth: 11,
    fixedDay: 14,
    durationDays: 1,
  },
  {
    key: "annual-day",
    label: "Annual Day",
    title: "Happy Annual Day!",
    message: "Let's celebrate our students' creativity, teamwork, and achievements!",
    effectType: "confetti",
    colors: ["#6E5DEF", "#F59E0B", "#10B981", "#EC4899"],
    accentColor: "#6E5DEF",
    audience: "all",
    placement: "both",
  },
  {
    key: "new-year",
    label: "New Year",
    title: "Happy New Year!",
    message: "Wishing our entire school community a bright, healthy year ahead.",
    effectType: "fireworks",
    colors: ["#F59E0B", "#8B5CF6", "#06B6D4", "#FDE047"],
    accentColor: "#7C3AED",
    audience: "all",
    placement: "both",
    fixedMonth: 1,
    fixedDay: 1,
    durationDays: 1,
  },
];

export function formatYyyyMmDd(date: Date): string {
  const y = date.getFullYear().toString().padStart(4, "0");
  const m = (date.getMonth() + 1).toString().padStart(2, "0");
  const d = date.getDate().toString().padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isValidDayKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function normalizeHexColor(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let hex = raw.trim().replace(/^#/, "");
  if (hex.length === 8) hex = hex.slice(2); // accept #AARRGGBB -> #RRGGBB
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  return `#${hex.toUpperCase()}`;
}

export function parseFestivalItem(raw: unknown): FestivalItem | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  const id = String(m.id ?? "").trim();
  const title = String(m.title ?? "").trim();
  if (!id || !title) return null;

  const effectRaw = String(m.effectType ?? "confetti").trim().toLowerCase();
  const effectType: FestivalEffectType = (FESTIVAL_EFFECT_TYPES as readonly string[]).includes(effectRaw)
    ? (effectRaw as FestivalEffectType)
    : "confetti";

  const placementRaw = String(m.placement ?? "both").trim().toLowerCase();
  const placement: FestivalPlacement =
    placementRaw === "banner" || placementRaw === "popup" || placementRaw === "both"
      ? placementRaw
      : "both";

  const audienceRaw = String(m.audience ?? "all").trim().toLowerCase();
  const audience: FestivalAudience =
    audienceRaw === "parents" || audienceRaw === "staff" || audienceRaw === "all"
      ? audienceRaw
      : "all";

  const rawColors = Array.isArray(m.colors) ? m.colors : [];
  const colors = rawColors
    .map(normalizeHexColor)
    .filter((c): c is string => Boolean(c));

  const accentColor = normalizeHexColor(m.accentColor) ?? undefined;
  const startDate = String(m.startDate ?? "").trim();
  const endDate = String(m.endDate ?? "").trim() || startDate;

  return {
    id,
    title,
    message: String(m.message ?? "").trim(),
    startDate,
    endDate,
    enabled: m.enabled !== false,
    effectType,
    colors: colors.length > 0 ? colors : [...DEFAULT_COLORS_BY_EFFECT[effectType]],
    accentColor,
    placement,
    audience,
    lottieUrl: String(m.lottieUrl ?? "").trim(),
    lottieJson: String(m.lottieJson ?? "").trim(),
    stickerUrl: String(m.stickerUrl ?? "").trim(),
  };
}

export function parseFestivalConfig(raw: unknown): FestivalConfig {
  if (!raw || typeof raw !== "object") return EMPTY_FESTIVAL_CONFIG;
  const m = raw as Record<string, unknown>;
  const rawItems = Array.isArray(m.items) ? m.items : [];
  const items = rawItems
    .map(parseFestivalItem)
    .filter((x): x is FestivalItem => x !== null);
  return {
    birthdayEnabled: m.birthdayEnabled !== false,
    items,
  };
}

export function serializeFestivalConfig(config: FestivalConfig) {
  return {
    birthdayEnabled: config.birthdayEnabled,
    items: config.items.map((item) => ({
      id: item.id.trim(),
      title: item.title.trim(),
      message: item.message.trim(),
      startDate: item.startDate.trim(),
      endDate: (item.endDate || item.startDate).trim(),
      enabled: item.enabled,
      effectType: item.effectType,
      colors: item.colors.length > 0 ? item.colors : DEFAULT_COLORS_BY_EFFECT[item.effectType],
      ...(item.accentColor ? { accentColor: item.accentColor } : {}),
      placement: item.placement,
      audience: item.audience,
      lottieUrl: item.lottieUrl.trim(),
      lottieJson: item.lottieJson.trim(),
      stickerUrl: item.stickerUrl.trim(),
    })),
  };
}

export function festivalStatus(item: FestivalItem, referenceDate = new Date()): FestivalLifecycleStatus {
  if (!item.enabled) return "disabled";
  const today = formatYyyyMmDd(referenceDate);
  const start = item.startDate.trim();
  const end = (item.endDate || item.startDate).trim();
  if (!isValidDayKey(start) || !isValidDayKey(end)) return "disabled";
  if (today < start) return "upcoming";
  if (today > end) return "ended";
  return "active";
}

export function activeFestivalsForWeb(config: FestivalConfig, referenceDate = new Date()): FestivalItem[] {
  return config.items.filter((item) => festivalStatus(item, referenceDate) === "active");
}

export function validateLottieJson(raw: string): { ok: true; compact: string; byteLength: number } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "Lottie JSON is empty." };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: "File is not valid JSON." };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Lottie JSON must be a JSON object." };
  }

  const obj = parsed as Record<string, unknown>;
  const hasGeometry =
    typeof obj.w === "number" &&
    typeof obj.h === "number" &&
    typeof obj.fr === "number" &&
    typeof obj.op === "number" &&
    Array.isArray(obj.layers);

  if (!hasGeometry) {
    return { ok: false, error: "Missing required Lottie fields (w, h, fr, op, layers)." };
  }

  const compact = JSON.stringify(parsed);
  const byteLength = new TextEncoder().encode(compact).length;
  return { ok: true, compact, byteLength };
}

export function isValidOptionalHttpUrl(raw: string): boolean {
  const s = raw.trim();
  if (!s) return true;
  try {
    const parsed = new URL(s);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function validateFestivalItem(item: FestivalItem): string | null {
  if (!item.title.trim()) return "Title is required.";
  if (!isValidDayKey(item.startDate.trim())) return "Start date must be YYYY-MM-DD.";
  const end = (item.endDate || item.startDate).trim();
  if (!isValidDayKey(end)) return "End date must be YYYY-MM-DD.";
  if (end < item.startDate.trim()) return "End date cannot be earlier than start date.";
  if (!isValidOptionalHttpUrl(item.lottieUrl)) return "Lottie URL must start with https:// or http://.";
  if (!isValidOptionalHttpUrl(item.stickerUrl)) return "Sticker image URL must start with https:// or http://.";
  if (item.lottieJson.trim()) {
    const res = validateLottieJson(item.lottieJson);
    if (!res.ok) return res.error;
    if (res.byteLength > MAX_INLINE_LOTTIE_BYTES) {
      return `Inline Lottie JSON exceeds ${Math.round(MAX_INLINE_LOTTIE_BYTES / 1024)} KB limit.`;
    }
  }
  return null;
}

export type FestivalVisualThemeKey =
  | "newYear"
  | "pongal"
  | "diwali"
  | "republic"
  | "christmas"
  | "eid"
  | "birthday"
  | "teachersDay"
  | "celebration";

export interface FestivalVisualThemeInfo {
  key: FestivalVisualThemeKey;
  label: string;
  hasBundledArt: boolean;
}

/** Matches Flutter `resolveFestivalTheme` so the portal shows which mobile scene renders. */
export function resolveFestivalThemeInfo(
  item: Pick<FestivalItem, "id" | "title" | "message" | "effectType">
): FestivalVisualThemeInfo {
  const text = `${item.id} ${item.title} ${item.message}`.toLowerCase();
  if (text.includes("pongal") || text.includes("sankranti") || text.includes("harvest")) {
    return { key: "pongal", label: "Pongal", hasBundledArt: true };
  }
  if (text.includes("diwali") || text.includes("deepavali") || text.includes("deepam")) {
    return { key: "diwali", label: "Diwali", hasBundledArt: true };
  }
  if (
    text.includes("republic") ||
    text.includes("independence") ||
    text.includes("gandhi") ||
    text.includes("tricolor")
  ) {
    return { key: "republic", label: "Republic / Independence Day", hasBundledArt: true };
  }
  if (text.includes("christmas") || text.includes("xmas") || text.includes("x-mas")) {
    return { key: "christmas", label: "Christmas", hasBundledArt: true };
  }
  if (
    text.includes("eid") ||
    text.includes("ramadan") ||
    text.includes("ramzan") ||
    text.includes("bakrid") ||
    text.includes("mubarak")
  ) {
    return { key: "eid", label: "Eid (Crescent Glow)", hasBundledArt: false };
  }
  if (text.includes("birthday") || text.includes("bday")) {
    return { key: "birthday", label: "Student Birthday", hasBundledArt: true };
  }
  if (text.includes("teacher") || text.includes("guru")) {
    return { key: "teachersDay", label: "Teachers' Day", hasBundledArt: false };
  }
  if (text.includes("new year") || text.includes("newyear")) {
    return { key: "newYear", label: "New Year", hasBundledArt: true };
  }

  switch (item.effectType) {
    case "fireworks":
      return { key: "newYear", label: "New Year", hasBundledArt: true };
    case "tricolor":
      return { key: "republic", label: "Republic / Independence Day", hasBundledArt: true };
    case "snow":
      return { key: "christmas", label: "Christmas", hasBundledArt: true };
    case "stars":
      return { key: "eid", label: "Eid (Crescent Glow)", hasBundledArt: false };
    case "balloons":
      return { key: "birthday", label: "Student Birthday", hasBundledArt: true };
    case "petals":
      return { key: "pongal", label: "Pongal", hasBundledArt: true };
    default:
      return { key: "celebration", label: "Celebration Glow", hasBundledArt: false };
  }
}

export function buildPresetDraft(preset: FestivalPreset, today = new Date()): FestivalItem {
  let start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (preset.fixedMonth && preset.fixedDay) {
    const candidate = new Date(today.getFullYear(), preset.fixedMonth - 1, preset.fixedDay);
    if (formatYyyyMmDd(candidate) < formatYyyyMmDd(start)) {
      candidate.setFullYear(today.getFullYear() + 1);
    }
    start = candidate;
  }
  const span = Math.max(1, preset.durationDays ?? 1) - 1;
  const end = new Date(start);
  end.setDate(end.getDate() + span);

  return {
    id: `${preset.key}_${formatYyyyMmDd(start)}`,
    title: preset.title,
    message: preset.message,
    startDate: formatYyyyMmDd(start),
    endDate: formatYyyyMmDd(end),
    enabled: true,
    effectType: preset.effectType,
    colors: [...preset.colors],
    accentColor: preset.accentColor,
    placement: preset.placement,
    audience: preset.audience,
    lottieUrl: "",
    lottieJson: "",
    stickerUrl: "",
  };
}
