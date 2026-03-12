import {
  UserPlus, Users, IndianRupee, Bell, Bus, GraduationCap, Car, HeartHandshake, LayoutDashboard,
} from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";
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

function NavDropdownItem({ title, url, icon: Icon, desc, color }: typeof studentItems[0]) {
  const location = useLocation();
  const isActive = location.pathname === url;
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

export function TopNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const isStudentActive = studentItems.some((i) => location.pathname === i.url);
  const isFacultyActive = facultyItems.some((i) => location.pathname === i.url) || location.pathname === "/faculty";

  return (
    <header className="h-20 bg-white border-b border-slate-100 flex items-center px-8 sticky top-0 z-50 shadow-sm w-full">

      {/* ── Logo ── */}
      <NavLink to="/" className="flex items-center gap-3 mr-10 shrink-0 group">
        <img
          src="https://i.ibb.co/qYxNQQPx/Picture2.png"
          alt="SVV School Logo"
          className="h-14 w-14 rounded-xl object-contain drop-shadow-sm"
        />
        <div className="flex flex-col justify-center">
          <p className="text-slate-900 text-base font-black leading-tight tracking-tight">SVV HI-TECH</p>
          <p className="text-[11px] font-bold text-pink-500 leading-tight tracking-widest uppercase">Sri Vinayaga Vidyalaya</p>
          <p className="text-[9px] font-semibold text-slate-400 leading-tight tracking-wider uppercase">School · Tamil Nadu</p>
        </div>
      </NavLink>

      {/* ── Divider ── */}
      <div className="h-8 w-px bg-slate-100 mr-6 shrink-0" />

      {/* ── Navigation ── */}
      <nav className="flex items-center gap-1 flex-1">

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

        {/* Transport direct link */}
        <NavLink
          to="/transport"
          className={({ isActive }) =>
            cn(
              "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all",
              isActive ? "text-pink-600 bg-pink-50" : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
            )
          }
        >
          <Bus className="h-4 w-4" />
          Transport
        </NavLink>

      </nav>

      {/* ── Right side ── */}
      <div className="flex items-center gap-2 shrink-0">
        <button className="relative h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-pink-500 hover:bg-pink-50 transition-colors">
          <Bell className="h-4 w-4" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-pink-500" />
        </button>
        <div className="h-6 w-px bg-slate-100 mx-1" />
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-full bg-gradient-to-br from-pink-400 to-pink-600 flex items-center justify-center text-white text-xs font-bold shadow-sm">
            AK
          </div>
          <div className="hidden sm:block">
            <p className="text-slate-700 text-xs font-semibold leading-tight">Admin</p>
            <p className="text-slate-400 text-[11px] leading-tight">Tamil Nadu</p>
          </div>
        </div>
      </div>

    </header>
  );
}
