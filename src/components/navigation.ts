import {
  UserPlus, Users, IndianRupee, Bus, Boxes, PackagePlus, ScanLine, Send, GraduationCap,
  HeartHandshake, LayoutDashboard, ShieldCheck, CheckCircle2, ClipboardCheck,
  Wallet, History, FileSpreadsheet, UserPen, Settings2, UserCog, MapPin, Route, Navigation,
  Bell, BookOpen, Megaphone, MessageSquareHeart, School, CalendarDays, KeyRound, ArrowUpCircle, DoorOpen, Building2, Sparkles,
  type LucideIcon,
} from "lucide-react";
import { FIREBASE_PROJECT_ID, hasPickup } from "@/lib/schoolProfileService";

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
      { title: "Student List", url: "/students", icon: Users },
      ...(hasPickup(FIREBASE_PROJECT_ID) ? [{ title: "Emergency Pickup", url: "/pickup", icon: ShieldCheck }] : []),
      { title: "Daily Attendance", url: "/attendance", icon: ClipboardCheck },
      { title: "Promote Students", url: "/promotion?tab=promote", icon: ArrowUpCircle },
      { title: "Ready to Leave", url: "/promotion?tab=leaving", icon: DoorOpen },
    ],
  },
  {
    // Each item opens a tab of the Fee Management page (/fees?tab=…).
    key: "fees",
    title: "Fee Management",
    icon: IndianRupee,
    dot: "bg-emerald-500",
    items: [
      { title: "Collect Fee", url: "/fees?tab=collect", icon: Wallet },
      { title: "History & Export", url: "/fees?tab=history", icon: History },
      { title: "Pending Fees", url: "/fees?tab=pending", icon: FileSpreadsheet },
      { title: "Edit Student Fee", url: "/fees?tab=edit-fee", icon: UserPen },
      { title: "Configuration", url: "/fees?tab=config", icon: Settings2 },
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
      { title: "Manage Staff", url: "/transport?tab=staff", icon: UserCog },
      { title: "Manage Buses", url: "/transport?tab=buses", icon: Bus },
      { title: "Manage Stops", url: "/transport?tab=stops", icon: MapPin },
      { title: "Manage Routes", url: "/transport?tab=routes", icon: Route },
      { title: "Live Track", url: "/transport?tab=live", icon: Navigation },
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
  {
    key: "academic",
    title: "Academic",
    icon: School,
    dot: "bg-teal-500",
    items: [
      { title: "Calendar", url: "/academic/calendar", icon: CalendarDays },
    ],
  },
  {
    key: "notifications",
    title: "Notifications",
    icon: Bell,
    dot: "bg-rose-500",
    items: [
      { title: "Homework", url: "/notifications?tab=homework", icon: BookOpen },
      { title: "Announcements", url: "/notifications?tab=announcements", icon: Megaphone },
      { title: "Parent Messages", url: "/notifications?tab=feedback", icon: MessageSquareHeart },
    ],
  },
  {
    key: "app-access",
    title: "App Access",
    icon: KeyRound,
    dot: "bg-slate-500",
    items: [
      { title: "Reset App PIN", url: "/app-pin", icon: KeyRound },
    ],
  },
  {
    key: "school",
    title: "School Settings",
    icon: Building2,
    dot: "bg-sky-500",
    items: [
      { title: "School Profile", url: "/school-profile", icon: Building2 },
      { title: "Festivals & Days", url: "/festivals", icon: Sparkles },
    ],
  },
];

/** Tab a page shows when its URL has no `?tab=`. */
const DEFAULT_TAB: Record<string, string> = { "/fees": "collect", "/notifications": "homework", "/promotion": "promote" };

/** Active check that understands `?tab=` sub-pages (same rules as the old nav). */
export function isItemActive(url: string, pathname: string, search: string) {
  const [path, query] = url.split("?");
  if (query) {
    const tab = new URLSearchParams(query).get("tab");
    const currentTab = new URLSearchParams(search).get("tab");
    // Opening /transport or /stock without a tab shows its dashboard tab (/fees: Collect Fee).
    return pathname === path && (currentTab ?? DEFAULT_TAB[path] ?? "dashboard") === tab;
  }
  return pathname === path;
}

export function isGroupActive(group: NavGroup, pathname: string) {
  return group.items.some((i) => pathname === i.url.split("?")[0]) ||
    (group.key === "faculty" && pathname.startsWith("/faculty"));
}
