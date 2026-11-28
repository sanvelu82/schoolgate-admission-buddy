import {
  UserPlus, Users, IndianRupee, Bus, Boxes, PackagePlus, ScanLine, Send, GraduationCap, Car,
  HeartHandshake, LayoutDashboard, ShieldCheck, CheckCircle2, ClipboardCheck,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { title: string; url: string; icon: LucideIcon };
export type NavGroup = { key: string; title: string; icon: LucideIcon; dot: string; items: NavItem[] };

/** Same destinations as the previous top navigation (desktop + mobile menus). */
export const dashboardItem: NavItem = { title: "Dashboard", url: "/", icon: LayoutDashboard };

export const navGroups: NavGroup[] = [
  {
    key: "students",
    title: "Students",
    icon: Users,
    dot: "bg-violet-500",
    items: [
      { title: "Admission", url: "/admission", icon: UserPlus },
      { title: "Fee Management", url: "/fees", icon: IndianRupee },
      { title: "Student List", url: "/students", icon: Users },
      { title: "Emergency Pickup", url: "/pickup", icon: ShieldCheck },
      { title: "Daily Attendance", url: "/attendance", icon: ClipboardCheck },
    ],
  },
  {
    key: "faculty",
    title: "Faculty",
    icon: GraduationCap,
    dot: "bg-indigo-600",
    items: [
      { title: "All Faculty", url: "/faculty", icon: Users },
      { title: "Attendance", url: "/faculty/attendance", icon: CheckCircle2 },
      { title: "Report", url: "/faculty/report", icon: LayoutDashboard },
      { title: "Teachers", url: "/faculty/teachers", icon: GraduationCap },
      { title: "Support", url: "/faculty/staff", icon: HeartHandshake },
    ],
  },
  {
    key: "transport",
    title: "Transport",
    icon: Bus,
    dot: "bg-cyan-500",
    items: [
      { title: "Dashboard", url: "/transport?tab=dashboard", icon: LayoutDashboard },
      { title: "Buses", url: "/transport?tab=buses", icon: Bus },
      { title: "Stops", url: "/transport?tab=stops", icon: Send },
      { title: "Routes", url: "/transport?tab=routes", icon: Car },
    ],
  },
  {
    key: "stock",
    title: "Stock",
    icon: Boxes,
    dot: "bg-amber-500",
    items: [
      { title: "Dashboard", url: "/stock?tab=dashboard", icon: LayoutDashboard },
      { title: "Create Stock", url: "/stock?tab=create", icon: PackagePlus },
      { title: "Add Stock", url: "/stock?tab=add", icon: Boxes },
      { title: "Bulk Class", url: "/stock?tab=bulk", icon: Send },
      { title: "Individual + Scan", url: "/stock?tab=individual", icon: ScanLine },
    ],
  },
];

/** Active check that understands `?tab=` sub-pages (same rules as the old nav). */
export function isItemActive(url: string, pathname: string, search: string) {
  const [path, query] = url.split("?");
  if (query) {
    const tab = new URLSearchParams(query).get("tab");
    const currentTab = new URLSearchParams(search).get("tab");
    // Opening /transport or /stock without a tab shows its dashboard tab.
    return pathname === path && (currentTab ?? "dashboard") === tab;
  }
  return pathname === path;
}

export function isGroupActive(group: NavGroup, pathname: string) {
  return group.items.some((i) => pathname === i.url.split("?")[0]) ||
    (group.key === "faculty" && pathname.startsWith("/faculty"));
}
