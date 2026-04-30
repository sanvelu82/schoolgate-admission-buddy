import {
  UserPlus, Users, IndianRupee, Bell, Bus, Boxes, PackagePlus, ScanLine, Send, GraduationCap, Car, HeartHandshake, LayoutDashboard, LogOut, Key, Settings,
  Menu,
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

const studentItems = [
  { title: "Admission", url: "/admission", icon: UserPlus, desc: "Register & enroll new students", color: "bg-pink-100 text-pink-600" },
  { title: "Fee Management", url: "/fees", icon: IndianRupee, desc: "Collect fees & generate receipts", color: "bg-emerald-100 text-emerald-600" },
  { title: "Student List", url: "/students", icon: Users, desc: "Browse & manage all students", color: "bg-blue-100 text-blue-600" },
];

const facultyItems = [
  { title: "Teachers", url: "/faculty/teachers", icon: GraduationCap, desc: "Subject & class teachers", color: "bg-pink-100 text-pink-600" },
  { title: "Drivers", url: "/faculty/drivers", icon: Car, desc: "Bus & van drivers", color: "bg-blue-100 text-blue-600" },
  { title: "Support Staff", url: "/faculty/staff", icon: HeartHandshake, desc: "Aunty, helpers & support", color: "bg-violet-100 text-violet-600" },
];

const transportItems = [
  { title: "Dashboard", url: "/transport?tab=dashboard", icon: LayoutDashboard, desc: "Transport overview and stats", color: "bg-blue-100 text-blue-600" },
  { title: "Buses", url: "/transport?tab=buses", icon: Bus, desc: "Add & manage buses", color: "bg-amber-100 text-amber-600" },
  { title: "Stops", url: "/transport?tab=stops", icon: Send, desc: "Create & assign stops", color: "bg-emerald-100 text-emerald-600" },
  { title: "Routes", url: "/transport?tab=routes", icon: Car, desc: "Create & manage routes per bus", color: "bg-violet-100 text-violet-600" },
];

const stockItems = [
  { title: "Dashboard", url: "/stock?tab=dashboard", icon: LayoutDashboard, desc: "Stock overview and alerts", color: "bg-amber-100 text-amber-600" },
  { title: "Create Stock", url: "/stock?tab=create", icon: PackagePlus, desc: "Create new inventory items", color: "bg-pink-100 text-pink-600" },
  { title: "Add Stock", url: "/stock?tab=add", icon: Boxes, desc: "Increase available quantity", color: "bg-emerald-100 text-emerald-600" },
  { title: "Bulk Class", url: "/stock?tab=bulk", icon: Send, desc: "Issue stock to an entire class", color: "bg-blue-100 text-blue-600" },
  { title: "Individual + Scan", url: "/stock?tab=individual", icon: ScanLine, desc: "Scan code and issue to one student", color: "bg-violet-100 text-violet-600" },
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
        isActive ? "bg-slate-50" : "hover:bg-slate-50"
      )}
    >
      <div className={cn("h-9 w-9 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-110", color)}>
        <Icon className="h-4 w-4" />
      </div>
      <div>
        <p className={cn("text-sm font-semibold leading-tight", isActive ? "text-pink-600" : "text-slate-800")}>{title}</p>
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
        "flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-colors",
        active ? "bg-pink-50 text-pink-600" : "text-slate-700 hover:bg-slate-50",
      )}
    >
      <Icon className="h-4 w-4" />
      <span>{title}</span>
    </NavLink>
  );
}

export function TopNav() {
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

  // Get user initials
  const userInitials = user?.email
    ?.split("@")[0]
    .split(".")
    .map((part) => part[0].toUpperCase())
    .join("")
    .substring(0, 2) || "AD";

  return (
    <header className="sticky top-0 z-50 flex h-auto w-full items-center border-b border-slate-100 bg-white px-3 py-3 shadow-sm sm:px-4 lg:h-20 lg:px-8">

      {/* ── Logo ── */}
      <NavLink to="/" className="flex min-w-0 items-center gap-2.5 shrink-0 group sm:gap-3 lg:mr-10">
        <img
          src="/school-logo.png"
          alt="SVV School Logo"
          className="h-11 w-11 rounded-xl object-contain drop-shadow-sm sm:h-14 sm:w-14"
        />
        <div className="flex min-w-0 flex-col justify-center">
          <p className="truncate text-sm font-black leading-tight tracking-tight text-slate-900 sm:text-base">SVV HI-TECH</p>
          <p className="hidden text-[11px] font-bold leading-tight tracking-widest text-pink-500 uppercase sm:block">Sri Vinayaga Vidyalaya</p>
          <p className="hidden text-[9px] font-semibold leading-tight tracking-wider text-slate-400 uppercase sm:block">School · Tamil Nadu</p>
        </div>
      </NavLink>

      {/* ── Divider ── */}
      <div className="mr-4 hidden h-8 w-px shrink-0 bg-slate-100 lg:block" />

      {/* ── Navigation ── */}
      <nav className="hidden flex-1 items-center gap-1 lg:flex">

        {/* Dashboard direct link */}
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            cn(
              "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all",
              isActive ? "text-pink-600 bg-pink-50" : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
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
                  "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all h-auto bg-transparent hover:bg-slate-50 data-[state=open]:bg-slate-50",
                  isStudentActive ? "text-pink-600 bg-pink-50 hover:bg-pink-50 data-[state=open]:bg-pink-50" : "text-slate-500 hover:text-slate-800"
                )}
              >
                <Users className="h-4 w-4" />
                Students
              </NavigationMenuTrigger>
              <NavigationMenuContent>
                <div className="w-[460px] p-4">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1 mb-3">Student Management</p>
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
                  "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all h-auto bg-transparent hover:bg-slate-50 data-[state=open]:bg-slate-50",
                  isFacultyActive ? "text-pink-600 bg-pink-50 hover:bg-pink-50 data-[state=open]:bg-pink-50" : "text-slate-500 hover:text-slate-800"
                )}
              >
                <GraduationCap className="h-4 w-4" />
                Faculty
              </NavigationMenuTrigger>
              <NavigationMenuContent>
                <div className="w-[460px] p-4">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1 mb-3">Faculty & Staff</p>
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
                  "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all h-auto bg-transparent hover:bg-slate-50 data-[state=open]:bg-slate-50",
                  isTransportActive ? "text-pink-600 bg-pink-50 hover:bg-pink-50 data-[state=open]:bg-pink-50" : "text-slate-500 hover:text-slate-800"
                )}
              >
                <Bus className="h-4 w-4" />
                Transport
              </NavigationMenuTrigger>
              <NavigationMenuContent>
                <div className="w-[460px] p-4">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1 mb-3">Transport Management</p>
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
                  "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all h-auto bg-transparent hover:bg-slate-50 data-[state=open]:bg-slate-50",
                  isStockActive ? "text-pink-600 bg-pink-50 hover:bg-pink-50 data-[state=open]:bg-pink-50" : "text-slate-500 hover:text-slate-800"
                )}
              >
                <Boxes className="h-4 w-4" />
                Stock
              </NavigationMenuTrigger>
              <NavigationMenuContent>
                <div className="w-[460px] p-4">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1 mb-3">Stock Management</p>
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
            <button className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 transition-colors hover:bg-slate-50">
              <Menu className="h-5 w-5" />
              <span className="sr-only">Open navigation menu</span>
            </button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[88vw] max-w-sm p-0">
            <SheetHeader className="border-b px-4 py-4 text-left">
              <SheetTitle className="text-base">Navigation</SheetTitle>
            </SheetHeader>
            <div className="max-h-[calc(100vh-5rem)] overflow-y-auto px-3 py-4">
              <div className="mb-4 flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
                <div className="h-10 w-10 rounded-xl bg-pink-50 flex items-center justify-center text-pink-600 font-bold">{userInitials}</div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{user?.displayName || "Admin"}</p>
                  <p className="truncate text-xs text-slate-500">{user?.email || "Tamil Nadu"}</p>
                </div>
              </div>

              <div className="space-y-1">
                <MobileNavLink title="Dashboard" url="/" icon={LayoutDashboard} active={location.pathname === "/"} />
                <MobileNavLink title="Students" url="/students" icon={Users} active={isStudentActive} />
                <MobileNavLink title="Faculty" url="/faculty" icon={GraduationCap} active={isFacultyActive} />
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
        <button className="relative h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-pink-500 hover:bg-pink-50 transition-colors">
          <Bell className="h-4 w-4" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-pink-500" />
        </button>
        <div className="h-6 w-px bg-slate-100 mx-1" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-2.5 hover:bg-slate-100 px-2 py-1 rounded-lg transition-colors cursor-pointer">
              <div className="h-9 w-9 rounded-full bg-gradient-to-br from-pink-400 to-pink-600 flex items-center justify-center text-white text-xs font-bold shadow-sm">
                {userInitials}
              </div>
              <div className="hidden sm:block">
                <p className="text-slate-700 text-xs font-semibold leading-tight">{user?.displayName || "Admin"}</p>
                <p className="text-slate-400 text-[11px] leading-tight truncate max-w-[120px]">{user?.email || "Tamil Nadu"}</p>
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <div className="px-2 py-1.5">
              <p className="text-xs font-semibold text-slate-900">{user?.displayName || "Admin User"}</p>
              <p className="text-xs text-slate-600 truncate">{user?.email}</p>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="cursor-pointer gap-2">
              <NavLink to="/settings" className="flex items-center">
                <Settings className="h-4 w-4" />
                Settings & Security
              </NavLink>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setChangePasswordOpen(true)} className="cursor-pointer gap-2">
              <Key className="h-4 w-4" />
              Change Password
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout} className="text-red-600 focus:text-red-600 focus:bg-red-50 cursor-pointer gap-2">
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
