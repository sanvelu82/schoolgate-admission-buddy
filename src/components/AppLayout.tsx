import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Menu } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { SidebarContents } from "@/components/AppSidebar";
import { SchoolHeader } from "@/components/SchoolHeader";
import { LicenseBanner, PausedScreen } from "@/components/license/LicenseNotice";
import { useLicenseStatus } from "@/lib/licenseService";
import { cn } from "@/lib/utils";

const COLLAPSE_KEY = "svv-sidebar-collapsed";

export default function AppLayout() {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const [mobileOpen, setMobileOpen] = useState(false);
  const { status, license } = useLicenseStatus();

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
  }, [collapsed]);

  // Close the mobile menu after navigating.
  useEffect(() => setMobileOpen(false), [location.pathname, location.search]);

  // Paused school (seller console or ended subscription): nothing but the pause page.
  if (status?.state === "paused") return <PausedScreen status={status} license={license} />;

  return (
    <div className="app-backdrop min-h-screen w-full">
      {/* ── School header (all screen sizes) ── */}
      <SchoolHeader
        leading={
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <button className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border text-foreground transition-colors hover:bg-muted lg:hidden">
                <Menu className="h-5 w-5" />
                <span className="sr-only">Open navigation menu</span>
              </button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[86vw] max-w-[300px] bg-sidebar p-0 pt-12">
              <SheetHeader className="sr-only">
                <SheetTitle>Navigation</SheetTitle>
              </SheetHeader>
              <SidebarContents onNavigate={() => setMobileOpen(false)} />
            </SheetContent>
          </Sheet>
        }
      />

      {/* ── Desktop sidebar (below the header) ── */}
      <aside
        className={cn(
          "fixed bottom-0 left-0 top-[76px] z-40 hidden flex-col bg-sidebar pt-4 transition-[width] duration-300 ease-out lg:flex",
          collapsed ? "w-[76px]" : "w-[272px]",
        )}
      >
        <SidebarContents collapsed={collapsed} onToggleCollapse={() => setCollapsed((c) => !c)} />
      </aside>

      {/* ── Content canvas ── */}
      <div className={cn("transition-[padding] duration-300 ease-out", collapsed ? "lg:pl-[76px]" : "lg:pl-[272px]")}>
        <main
          className={cn(
            "app-canvas relative min-h-[calc(100vh-64px)] w-full px-3 py-4 sm:px-4 sm:py-5",
            "lg:my-3 lg:mr-3 lg:min-h-[calc(100vh-100px)] lg:rounded-[28px] lg:border lg:border-border lg:px-6 lg:py-6 lg:shadow-[var(--shadow-soft)]",
          )}
        >
          <LicenseBanner status={status} />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
