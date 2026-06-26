import { useState } from "react";
import {
  LayoutDashboard,
  UserPlus,
  Users,
  IndianRupee,
  ClipboardCheck,
  Bus,
  Boxes,
  BookText,
  GraduationCap,
  Car,
  HeartHandshake,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { useLocation } from "react-router-dom";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  SidebarHeader,
  useSidebar,
} from "@/components/ui/sidebar";

const menuItems = [
  { title: "Dashboard",      url: "/",             icon: LayoutDashboard },
  { title: "New Admission",  url: "/admission",    icon: UserPlus },
  { title: "Students",       url: "/students",     icon: Users },
  { title: "Pickup",         url: "/pickup",       icon: ShieldCheck },
  { title: "Fee Management", url: "/fees",         icon: IndianRupee },
  { title: "Attendance",     url: "/attendance",   icon: ClipboardCheck },
  { title: "Transport",      url: "/transport",    icon: Bus },
  { title: "Stock",          url: "/stock",        icon: Boxes },
  { title: "Fee Structure",  url: "/fee-structure",icon: BookText },
];

const facultySubItems = [
  { title: "All Faculty",    url: "/faculty",          icon: GraduationCap },
  { title: "Teachers",       url: "/faculty/teachers", icon: GraduationCap },
  { title: "Support Staff",  url: "/faculty/staff",    icon: HeartHandshake },
];

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const location = useLocation();
  const [facultyOpen, setFacultyOpen] = useState(
    location.pathname.startsWith("/faculty"),
  );

  const isActive = (path: string) => location.pathname === path;
  const isFacultyActive = location.pathname.startsWith("/faculty");

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border px-4 py-4">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 shrink-0 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-sm">
            <GraduationCap className="h-4.5 w-4.5 text-white" />
          </div>
          {!collapsed && (
            <div className="overflow-hidden">
              <p className="text-sm font-semibold text-sidebar-foreground truncate">School Admin</p>
              <p className="text-[11px] text-muted-foreground truncate">Tamil Nadu</p>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Main Menu</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {menuItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive(item.url)}
                    tooltip={item.title}
                  >
                    <NavLink
                      to={item.url}
                      end
                      className="hover:bg-sidebar-accent"
                      activeClassName="bg-indigo-50 text-indigo-600 font-medium"
                    >
                      <item.icon className="h-4 w-4" />
                      {!collapsed && <span>{item.title}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}

              {/* Faculty with sub-items */}
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={isFacultyActive}
                  tooltip="Faculty"
                  onClick={() => !collapsed && setFacultyOpen((o) => !o)}
                  asChild={collapsed}
                >
                  {collapsed ? (
                    <NavLink
                      to="/faculty"
                      className="hover:bg-sidebar-accent"
                      activeClassName="bg-indigo-50 text-indigo-600 font-medium"
                    >
                      <GraduationCap className="h-4 w-4" />
                    </NavLink>
                  ) : (
                    <button className="flex items-center gap-2 w-full">
                      <GraduationCap className="h-4 w-4 shrink-0" />
                      <span className="flex-1 text-left">Faculty</span>
                      {facultyOpen
                        ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                        : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
                    </button>
                  )}
                </SidebarMenuButton>

                {!collapsed && facultyOpen && (
                  <SidebarMenuSub>
                    {facultySubItems.map((sub) => (
                      <SidebarMenuSubItem key={sub.url}>
                        <SidebarMenuSubButton asChild isActive={isActive(sub.url)}>
                          <NavLink
                            to={sub.url}
                            end
                            className="hover:bg-sidebar-accent"
                            activeClassName="bg-indigo-50 text-indigo-600 font-medium"
                          >
                            <sub.icon className="h-3.5 w-3.5" />
                            <span>{sub.title}</span>
                          </NavLink>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    ))}
                  </SidebarMenuSub>
                )}
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}

