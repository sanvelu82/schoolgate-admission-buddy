import {
  UserPlus, Users, IndianRupee, Bell, Bus, Boxes, PackagePlus, ScanLine, Send, GraduationCap, Car, HeartHandshake, LayoutDashboard, LogOut, Key, Settings,
  Menu, Sparkles, ShieldCheck, CheckCircle2
} from "lucide-react";
import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { authService } from "@/lib/authService";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import ChangePasswordDialog from "./ChangePasswordDialog";
import { cn } from "@/lib/utils";
import { useSchoolProfile } from "@/lib/schoolProfileService";

const studentItems = [
  { title: "Admission", url: "/admission", icon: UserPlus, desc: "Register & enroll new students", color: "bg-gradient-to-br from-pink-500 to-rose-500" },
  { title: "Fee Management", url: "/fees", icon: IndianRupee, desc: "Collect fees & generate receipts", color: "bg-gradient-to-br from-emerald-500 to-teal-500" },
  { title: "Student List", url: "/students", icon: Users, desc: "Browse & manage all students", color: "bg-gradient-to-br from-blue-500 to-indigo-500" },
  { title: "Emergency Pickup", url: "/pickup", icon: ShieldCheck, desc: "Verify student and parent IDs", color: "bg-gradient-to-br from-orange-500 to-red-500" },
];

const facultyItems = [
  { title: "All Faculty", url: "/faculty", icon: Users, desc: "Overview of all staff members", color: "bg-gradient-to-br from-indigo-500 to-purple-500" },
  { title: "Attendance", url: "/faculty/attendance", icon: CheckCircle2, desc: "Scan staff ID for check-in/out", color: "bg-gradient-to-br from-emerald-500 to-teal-500" },
  { title: "Report", url: "/faculty/report", icon: LayoutDashboard, desc: "Attendance summary & CSV export", color: "bg-gradient-to-br from-amber-500 to-orange-500" },
  { title: "Teachers", url: "/faculty/teachers", icon: GraduationCap, desc: "Manage teaching staff", color: "bg-gradient-to-br from-pink-500 to-rose-500" },
  { title: "Support", url: "/faculty/staff", icon: HeartHandshake, desc: "Manage support staff", color: "bg-gradient-to-br from-violet-500 to-purple-500" },
];

const transportItems = [
  { title: "Dashboard", url: "/transport?tab=dashboard", icon: LayoutDashboard, desc: "Transport overview and stats", color: "bg-gradient-to-br from-blue-500 to-indigo-500" },
  { title: "Buses", url: "/transport?tab=buses", icon: Bus, desc: "Add & manage buses", color: "bg-gradient-to-br from-amber-500 to-orange-500" },
  { title: "Stops", url: "/transport?tab=stops", icon: Send, desc: "Create & assign stops", color: "bg-gradient-to-br from-emerald-500 to-teal-500" },
  { title: "Routes", url: "/transport?tab=routes", icon: Car, desc: "Create & manage routes per bus", color: "bg-gradient-to-br from-violet-500 to-purple-500" },
];

const stockItems = [
  { title: "Dashboard", url: "/stock?tab=dashboard", icon: LayoutDashboard, desc: "Stock overview and alerts", color: "bg-gradient-to-br from-amber-500 to-orange-500" },
  { title: "Create Stock", url: "/stock?tab=create", icon: PackagePlus, desc: "Create new inventory items", color: "bg-gradient-to-br from-pink-500 to-rose-500" },
  { title: "Add Stock", url: "/stock?tab=add", icon: Boxes, desc: "Increase available quantity", color: "bg-gradient-to-br from-emerald-500 to-teal-500" },
  { title: "Bulk Class", url: "/stock?tab=bulk", icon: Send, desc: "Issue stock to an entire class", color: "bg-gradient-to-br from-blue-500 to-indigo-500" },
  { title: "Individual + Scan", url: "/stock?tab=individual", icon: ScanLine, desc: "Scan code and issue to one student", color: "bg-gradient-to-br from-violet-500 to-purple-500" },
];

function NavDropdownItem({ title, url, icon: Icon, desc, color }: typeof studentItems[0]) {
  const location = useLocation();
  const currentPathWithSearch = `${location.pathname}${location.search}`;
  const isActive = currentPathWithSearch === url || location.pathname === url;
  return (
    <NavLink
      to={url}
      className={cn(
        "flex items-center gap-3 px-3 py-3 rounded-xl transition-all group",
        isActive ? "bg-indigo-50/80" : "hover:bg-slate-50"
      )}
    >
      <div className={cn("h-9 w-9 rounded-xl flex items-center justify-center shrink-0 transition-all duration-300 group-hover:scale-110 group-hover:shadow-md", color)}>
        <Icon className="h-4 w-4 text-white" />
      </div>
      <div>
        <p className={cn("text-sm font-semibold leading-tight", isActive ? "text-indigo-600" : "text-slate-800")}>{title}</p>
        <p className="text-xs text-slate-400 leading-snug mt-0.5">{desc}</p>
      </div>
    </NavLink>
  );
}

function MobileNavLink({
  title,
  url,
  icon: Icon,
  active,
}: {
  title: string;
  url: string;
  icon: typeof LayoutDashboard;
  active: boolean;
}) {
  return (
    <NavLink
      to={url}
      end
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-all",
        active ? "bg-indigo-50 text-indigo-600 shadow-sm" : "text-slate-700 hover:bg-slate-50",
      )}
    >
      <Icon className="h-4 w-4" />
      <span>{title}</span>
    </NavLink>
  );
}

export function TopNav() {
  const school = useSchoolProfile();
  const location = useLocation();
  const { user } = useAuth();
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isStudentActive = studentItems.some((i) => location.pathname === i.url);
  const isFacultyActive = facultyItems.some((i) => location.pathname === i.url) || location.pathname === "/faculty";
  const isTransportActive = transportItems.some((i) => location.pathname === i.url) || location.pathname === "/transport";
  const isStockActive = location.pathname === "/stock";

  const handleLogout = () => {
    authService.logout();
    toast.success("Logged out successfully");
    window.location.replace("/login");
  };

  const userInitials = (user?.displayName || user?.email || "Admin")
    .split(/[\s.@_]+/)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("")
    .substring(0, 2);

  return (
    <header className="sticky top-0 z-50 flex h-auto w-full items-center px-3 py-3 sm:px-4 lg:h-[72px] lg:px-8 glass-nav">

      {/* ── Logo ── */}
      <NavLink to="/" className="flex min-w-0 items-center gap-2.5 shrink-0 group sm:gap-3 lg:mr-10">
        <div className="relative">
          <div className="absolute inset-0 rounded-xl bg-indigo-400/20 blur-lg opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
          <img
            src={school.logoUrl}
            alt={`${school.name} logo`}
            className="relative h-10 w-10 rounded-xl object-contain drop-shadow-sm sm:h-12 sm:w-12 transition-transform duration-300 group-hover:scale-105"
          />
        </div>
        <div className="flex min-w-0 flex-col justify-center">
          <p className="truncate text-sm font-extrabold leading-tight tracking-tight text-slate-900 sm:text-base">{school.shortName}</p>
          <p className="hidden text-[10px] font-bold leading-tight tracking-widest uppercase sm:block text-gradient bg-gradient-to-r from-indigo-600 to-violet-600" style={{ WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>{school.name}</p>
        </div>
      </NavLink>

      {/* ── Divider ── */}
      <div className="mr-4 hidden h-8 w-px shrink-0 bg-slate-200/60 lg:block" />

      {/* ── Navigation ── */}
      <nav className="hidden flex-1 items-center gap-0.5 lg:flex">

        {/* Dashboard direct link */}
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            cn(
              "flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-all relative",
              isActive ? "text-indigo-600 bg-indigo-50/80" : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
            )
          }
        >
          <LayoutDashboard className="h-4 w-4" />
          Dashboard
        </NavLink>

        {/* Students megamenu */}
        <NavigationMenu>
          <NavigationMenuList>
            <NavigationMenuItem>
              <NavigationMenuTrigger
                className={cn(
                  "flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-all h-auto bg-transparent hover:bg-slate-50 data-[state=open]:bg-slate-50",
                  isStudentActive ? "text-indigo-600 bg-indigo-50/80 hover:bg-indigo-50/80 data-[state=open]:bg-indigo-50/80" : "text-slate-500 hover:text-slate-800"
                )}
              >
                <Users className="h-4 w-4" />
                Students
              </NavigationMenuTrigger>
              <NavigationMenuContent>
                <div className="w-[460px] p-4 rounded-2xl">
                  <div className="flex items-center gap-2 px-1 mb-3">
                    <Sparkles className="h-3 w-3 text-indigo-400" />
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Student Management</p>
                  </div>
                  <div className="grid grid-cols-1 gap-0.5">
                    {studentItems.map((item) => (
                      <NavDropdownItem key={item.url} {...item} />
                    ))}
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 px-1">
                    <p className="text-[10px] text-slate-400">Manage complete student lifecycle from admission to graduation.</p>
                  </div>
                </div>
              </NavigationMenuContent>
            </NavigationMenuItem>
          </NavigationMenuList>
        </NavigationMenu>

        {/* Faculty megamenu */}
        <NavigationMenu>
          <NavigationMenuList>
            <NavigationMenuItem>
              <NavigationMenuTrigger
                className={cn(
                  "flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-all h-auto bg-transparent hover:bg-slate-50 data-[state=open]:bg-slate-50",
                  isFacultyActive ? "text-indigo-600 bg-indigo-50/80 hover:bg-indigo-50/80 data-[state=open]:bg-indigo-50/80" : "text-slate-500 hover:text-slate-800"
                )}
              >
                <GraduationCap className="h-4 w-4" />
                Faculty
              </NavigationMenuTrigger>
              <NavigationMenuContent>
                <div className="w-[460px] p-4 rounded-2xl">
                  <div className="flex items-center gap-2 px-1 mb-3">
                    <Sparkles className="h-3 w-3 text-violet-400" />
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Faculty & Staff</p>
                  </div>
                  <div className="grid grid-cols-1 gap-0.5">
                    {facultyItems.map((item) => (
                      <NavDropdownItem key={item.url} {...item} />
                    ))}
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 px-1">
                    <p className="text-[10px] text-slate-400">Manage all teaching and non-teaching staff records.</p>
                  </div>
                </div>
              </NavigationMenuContent>
            </NavigationMenuItem>
          </NavigationMenuList>
        </NavigationMenu>

        {/* Transport megamenu */}
        <NavigationMenu>
          <NavigationMenuList>
            <NavigationMenuItem>
              <NavigationMenuTrigger
                className={cn(
                  "flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-all h-auto bg-transparent hover:bg-slate-50 data-[state=open]:bg-slate-50",
                  isTransportActive ? "text-indigo-600 bg-indigo-50/80 hover:bg-indigo-50/80 data-[state=open]:bg-indigo-50/80" : "text-slate-500 hover:text-slate-800"
                )}
              >
                <Bus className="h-4 w-4" />
                Transport
              </NavigationMenuTrigger>
              <NavigationMenuContent>
                <div className="w-[460px] p-4 rounded-2xl">
                  <div className="flex items-center gap-2 px-1 mb-3">
                    <Sparkles className="h-3 w-3 text-blue-400" />
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Transport Management</p>
                  </div>
                  <div className="grid grid-cols-1 gap-0.5">
                    {transportItems.map((item) => (
                      <NavDropdownItem key={item.url} {...item} />
                    ))}
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 px-1">
                    <p className="text-[10px] text-slate-400">Manage buses, stops, and routes for all trips.</p>
                  </div>
                </div>
              </NavigationMenuContent>
            </NavigationMenuItem>
          </NavigationMenuList>
        </NavigationMenu>

        {/* Stock megamenu */}
        <NavigationMenu>
          <NavigationMenuList>
            <NavigationMenuItem>
              <NavigationMenuTrigger
                className={cn(
                  "flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-all h-auto bg-transparent hover:bg-slate-50 data-[state=open]:bg-slate-50",
                  isStockActive ? "text-indigo-600 bg-indigo-50/80 hover:bg-indigo-50/80 data-[state=open]:bg-indigo-50/80" : "text-slate-500 hover:text-slate-800"
                )}
              >
                <Boxes className="h-4 w-4" />
                Stock
              </NavigationMenuTrigger>
              <NavigationMenuContent>
                <div className="w-[460px] p-4 rounded-2xl">
                  <div className="flex items-center gap-2 px-1 mb-3">
                    <Sparkles className="h-3 w-3 text-amber-400" />
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Stock Management</p>
                  </div>
                  <div className="grid grid-cols-1 gap-0.5">
                    {stockItems.map((item) => (
                      <NavDropdownItem key={item.url} {...item} />
                    ))}
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 px-1">
                    <p className="text-[10px] text-slate-400">Manage stock creation, inward entries, and issue tracking.</p>
                  </div>
                </div>
              </NavigationMenuContent>
            </NavigationMenuItem>
          </NavigationMenuList>
        </NavigationMenu>

      </nav>

      <div className="flex flex-1 items-center justify-end gap-2 lg:hidden">
        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetTrigger asChild>
            <button className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200/60 text-slate-700 transition-all hover:bg-slate-50 hover:shadow-sm">
              <Menu className="h-5 w-5" />
              <span className="sr-only">Open navigation menu</span>
            </button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[88vw] max-w-sm p-0">
            <SheetHeader className="border-b px-4 py-4 text-left">
              <SheetTitle className="text-base font-bold">Navigation</SheetTitle>
            </SheetHeader>
            <div className="max-h-[calc(100vh-5rem)] overflow-y-auto px-3 py-4">
              {/* User card with gradient */}
              <div className="mb-4 flex items-center gap-3 rounded-2xl p-3"
                style={{ background: "linear-gradient(135deg, #eef2ff, #f5f3ff, #fdf4ff)" }}
              >
                <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white text-xs font-bold shadow-md">
                  {userInitials}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{user?.displayName || "Admin"}</p>
                  <p className="truncate text-xs text-slate-500">{user?.email || "Tamil Nadu"}</p>
                </div>
              </div>

              <div className="space-y-1">
                <MobileNavLink title="Dashboard" url="/" icon={LayoutDashboard} active={location.pathname === "/"} />
                <MobileNavLink title="Students" url="/students" icon={Users} active={isStudentActive} />
                <MobileNavLink title="Emergency Pickup" url="/pickup" icon={ShieldCheck} active={location.pathname === "/pickup"} />
                <MobileNavLink title="Faculty" url="/faculty" icon={GraduationCap} active={isFacultyActive} />
                <MobileNavLink title="Attendance" url="/faculty/attendance" icon={CheckCircle2} active={location.pathname === "/faculty/attendance"} />
                <MobileNavLink title="Transport" url="/transport" icon={Bus} active={isTransportActive} />
                <MobileNavLink title="Stock" url="/stock" icon={Boxes} active={isStockActive} />
                <MobileNavLink title="Fees" url="/fees" icon={IndianRupee} active={location.pathname === "/fees"} />
                <MobileNavLink title="Attendance" url="/attendance" icon={Bell} active={location.pathname === "/attendance"} />
              </div>

              <div className="mt-5 space-y-2 border-t pt-4">
                <NavLink
                  to="/settings"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <Settings className="h-4 w-4" />
                  Settings & Security
                </NavLink>
                <button
                  onClick={() => {
                    setChangePasswordOpen(true);
                    setMobileMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <Key className="h-4 w-4" />
                  Change Password
                </button>
                <button
                  onClick={handleLogout}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
                >
                  <LogOut className="h-4 w-4" />
                  Logout
                </button>
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </div>

      {/* ── Right side ── */}
      <div className="hidden items-center gap-2 shrink-0 lg:flex">
        <button className="relative h-9 w-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 transition-all">
          <Bell className="h-4 w-4" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-indigo-500" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-indigo-500 animate-notification-ping" />
        </button>
        <div className="h-6 w-px bg-slate-200/60 mx-1" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-2.5 hover:bg-slate-50 px-2 py-1.5 rounded-xl transition-all cursor-pointer group">
              <div className="relative">
                <div className="absolute -inset-0.5 rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                <div className="relative h-9 w-9 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white text-xs font-bold shadow-sm">
                  {userInitials}
                </div>
              </div>
              <div className="hidden sm:block">
                <p className="text-slate-700 text-xs font-semibold leading-tight">{user?.displayName || "Admin"}</p>
                <p className="text-slate-400 text-[11px] leading-tight truncate max-w-[120px]">{user?.email || "Tamil Nadu"}</p>
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 rounded-xl p-1.5 shadow-lg border-slate-200/60">
            <div className="px-2.5 py-2">
              <p className="text-xs font-bold text-slate-900">{user?.displayName || "Admin User"}</p>
              <p className="text-xs text-slate-500 truncate">{user?.email}</p>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="cursor-pointer gap-2 rounded-lg">
              <NavLink to="/settings" className="flex items-center">
                <Settings className="h-4 w-4" />
                Settings & Security
              </NavLink>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setChangePasswordOpen(true)} className="cursor-pointer gap-2 rounded-lg">
              <Key className="h-4 w-4" />
              Change Password
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout} className="text-red-600 focus:text-red-600 focus:bg-red-50 cursor-pointer gap-2 rounded-lg">
              <LogOut className="h-4 w-4" />
              Logout
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Change Password Dialog */}
      <ChangePasswordDialog open={changePasswordOpen} onOpenChange={setChangePasswordOpen} />

    </header>
  );
}
