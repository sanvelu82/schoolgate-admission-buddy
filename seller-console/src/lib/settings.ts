// Seller's own settings, kept in this browser (localStorage). Not secret.
import type { SellerContact } from "../../../functions/src/licenseLogic";

export interface ConsoleSettings {
  /** Shown to a school on its "service paused" screen and in its banners. */
  support: SellerContact;
  defaultTrialDays: number;
}

const KEY = "danubeConsoleSettings";

export const DEFAULT_SETTINGS: ConsoleSettings = {
  support: { name: "Danube", phone: "", email: "" },
  defaultTrialDays: 30,
};

export function loadSettings(): ConsoleSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<ConsoleSettings> | null;
    if (!raw) return DEFAULT_SETTINGS;
    return {
      support: { ...DEFAULT_SETTINGS.support, ...(raw.support ?? {}) },
      defaultTrialDays: Number(raw.defaultTrialDays) >= 1 ? Number(raw.defaultTrialDays) : DEFAULT_SETTINGS.defaultTrialDays,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: ConsoleSettings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function supportIsSet(s: ConsoleSettings): boolean {
  return Boolean(s.support.name.trim() && (s.support.phone.trim() || s.support.email.trim()));
}
