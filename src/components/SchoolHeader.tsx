import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ParentMessagesBell } from "@/components/notifications/ParentMessagesBell";
import { useSchoolProfile } from "@/lib/schoolProfileService";

/**
 * Full-width school header: crest medallion followed by the two-line school name.
 * Colours come from the theme tokens (plus the crest's navy / gold), so it adapts
 * to light and dark mode. `leading` holds the mobile menu button.
 */
export function SchoolHeader({ leading }: { leading?: ReactNode }) {
  const school = useSchoolProfile();
  const today = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <header className="school-header sticky top-0 z-50 h-16 w-full lg:h-[76px]">
      <div className="flex h-full items-center gap-3 px-3 sm:px-4 lg:gap-4 lg:px-6">
        {leading}

        <NavLink to="/" className="group flex min-w-0 flex-1 items-center gap-3 lg:gap-4" aria-label={`${school.shortName} home`}>
          {/* Crest medallion — light disc keeps the navy crest readable in dark mode */}
          <span className="school-crest relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full lg:h-[54px] lg:w-[54px]">
            <img
              src={school.logoUrl}
              alt={`${school.name} logo`}
              className="h-full w-full scale-[1.28] object-contain transition-transform duration-300 group-hover:scale-[1.36]"
            />
          </span>

          {/* Gold rule between crest and name */}
          <span className="school-rule hidden h-9 w-px shrink-0 sm:block" aria-hidden />

          <span className="flex min-w-0 flex-col justify-center">
            <span className="school-title truncate text-[17px] leading-none sm:text-xl lg:text-[23px]">
              {school.shortName}
            </span>
            <span className="school-subtitle mt-1 truncate text-[9.5px] font-semibold uppercase leading-tight tracking-[0.14em] sm:text-[11px] sm:tracking-[0.22em] lg:mt-1.5 lg:text-xs">
              {school.tagline}
            </span>
          </span>
        </NavLink>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground md:inline-flex">
            <CalendarDays className="h-3.5 w-3.5 text-[hsl(var(--brand-gold))]" />
            {today}
          </span>
          <ParentMessagesBell />
          <ThemeToggle compact />
        </div>
      </div>
    </header>
  );
}
