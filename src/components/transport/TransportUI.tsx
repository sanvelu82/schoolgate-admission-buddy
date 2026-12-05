import type { ComponentType, ReactNode } from "react";
import { Moon, Search, Sun } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Small, plain building blocks for the Transport pages, styled like the
 * Students and Fee pages (white cards, grey table headers, soft pills).
 */

type IconType = ComponentType<{ className?: string }>;

/** Table header cell, same look as the Student List table. */
export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <th className={cn("px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap", className)}>
      {children}
    </th>
  );
}

/** Search box with a leading icon (Student List style). */
export function SearchInput({ value, onChange, placeholder, className }: {
  value: string; onChange: (v: string) => void; placeholder?: string; className?: string;
}) {
  return (
    <div className={cn("relative w-full sm:max-w-sm", className)}>
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="bg-card pl-9 text-sm" />
    </div>
  );
}

/** Active / Inactive pill. */
export function StatusPill({ active }: { active: boolean }) {
  return (
    <span className={cn(
      "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold",
      active ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-muted text-muted-foreground",
    )}>
      {active ? "Active" : "Inactive"}
    </span>
  );
}

/** Soft coloured chip, e.g. a bus number or trip type. */
export function Chip({ children, tone = "violet", icon: Icon }: {
  children: ReactNode; tone?: "violet" | "blue" | "amber" | "indigo" | "slate" | "emerald"; icon?: IconType;
}) {
  const tones = {
    violet: "bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300",
    blue: "bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300",
    amber: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300",
    indigo: "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300",
    emerald: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
    slate: "bg-muted text-muted-foreground",
  } as const;
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold", tones[tone])}>
      {Icon && <Icon className="h-3 w-3" />}
      {children}
    </span>
  );
}

/** Morning and evening times with small sun / moon icons. */
export function TimePair({ morning, evening, className }: { morning?: string; evening?: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-3 text-xs text-muted-foreground", className)}>
      <span className="inline-flex items-center gap-1" title="Morning pickup">
        <Sun className="h-3 w-3 text-amber-500" />
        <span className="tabular-nums">{morning || "--:--"}</span>
      </span>
      <span className="inline-flex items-center gap-1" title="Evening drop">
        <Moon className="h-3 w-3 text-indigo-500" />
        <span className="tabular-nums">{evening || "--:--"}</span>
      </span>
    </span>
  );
}

const AVATAR_COLORS = ["bg-blue-500", "bg-violet-500", "bg-emerald-500", "bg-amber-500", "bg-pink-500", "bg-teal-500"];

export const initialsOf = (name?: string) =>
  (name || "?").trim().split(/\s+/).map((n) => n[0]).join("").toUpperCase().slice(0, 2);

/** Round initials avatar (Student List style), or the photo when there is one. */
export function Avatar({ name, photo, index = 0, size = 36 }: { name?: string; photo?: string; index?: number; size?: number }) {
  return (
    <div
      className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold text-white", AVATAR_COLORS[index % AVATAR_COLORS.length])}
      style={{ width: size, height: size }}
    >
      {photo ? <img src={photo} alt={name} className="h-full w-full object-cover" /> : initialsOf(name)}
    </div>
  );
}

/** Empty message used inside tables and cards. */
export function EmptyMessage({ icon: Icon, title, hint }: { icon: IconType; title: string; hint?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
        <Icon className="h-7 w-7 text-muted-foreground/50" />
      </div>
      <p className="text-sm font-medium text-muted-foreground">{title}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Grey summary strip (same as the Pending Fee Report totals row). */
export function SummaryBar({ items, children }: { items: Array<{ label: string; value: ReactNode; className?: string }>; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-muted/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {items.map((it) => (
          <span key={it.label} className={it.className}>{it.label}: <strong>{it.value}</strong></span>
        ))}
      </div>
      {children}
    </div>
  );
}
