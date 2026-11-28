import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Menu } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { SidebarContents } from "@/components/AppSidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { cn } from "@/lib/utils";

const COLLAPSE_KEY = "svv-sidebar-collapsed";

export default function AppLayout() {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
  }, [collapsed]);

  // Close the mobile menu after navigating.
  useEffect(() => setMobileOpen(false), [location.pathname, location.search]);

  return (
    <div className="app-backdrop min-h-screen w-full">
      {/* ── Desktop sidebar ── */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden flex-col bg-sidebar pt-4 transition-[width] duration-300 ease-out lg:flex",
          collapsed ? "w-[76px]" : "w-[272px]",
        )}
      >
        <SidebarContents collapsed={collapsed} onToggleCollapse={() => setCollapsed((c) => !c)} />
      </aside>

      {/* ── Mobile top bar ── */}
      <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-border bg-sidebar/90 px-3 py-2.5 backdrop-blur-md sm:px-4 lg:hidden">
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <button className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border text-foreground transition-colors hover:bg-muted">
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
        <NavLink to="/" className="flex min-w-0 flex-1 items-center gap-2.5">
          <img src="/school-logo.png" alt="SVV School Logo" className="h-9 w-9 rounded-xl object-contain" />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold leading-tight tracking-tight text-foreground">SVV HI-TECH</p>
            <p className="truncate text-[10px] font-semibold uppercase leading-tight tracking-widest text-muted-foreground">
              Sri Vinayaga Vidyalaya
            </p>
          </div>
        </NavLink>
        <ThemeToggle compact />
      </header>

      {/* ── Content canvas ── */}
      <div className={cn("transition-[padding] duration-300 ease-out", collapsed ? "lg:pl-[76px]" : "lg:pl-[272px]")}>
        <main
          className={cn(
            "app-canvas relative min-h-[calc(100vh-61px)] w-full px-3 py-4 sm:px-4 sm:py-5",
            "lg:my-3 lg:mr-3 lg:min-h-[calc(100vh-24px)] lg:rounded-[28px] lg:border lg:border-border lg:px-6 lg:py-6 lg:shadow-[var(--shadow-soft)]",
          )}
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
