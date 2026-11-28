import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  ChevronDown, ChevronsUpDown, Key, LogOut, PanelLeftClose, PanelLeftOpen, Settings, Plus, Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { authService } from "@/lib/authService";
import { useAuth } from "@/contexts/AuthContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/ThemeToggle";
import ChangePasswordDialog from "@/components/ChangePasswordDialog";
import { dashboardItem, isGroupActive, isItemActive, navGroups, type NavItem } from "@/components/navigation";

/* Same logout behaviour as the previous top navigation. */
function handleLogout() {
  authService.logout();
  toast.success("Logged out successfully");
  window.location.replace("/login");
}

function useUserInfo() {
  const { user } = useAuth();
  const name = user?.displayName || "Admin";
  const email = user?.email || "Tamil Nadu";
  const initials = (user?.displayName || user?.email || "Admin")
    .split(/[\s.@_]+/)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("")
    .substring(0, 2);
  return { name, email, initials };
}

function Avatar({ initials, size = "md" }: { initials: string; size?: "sm" | "md" }) {
  return (
    <div className="relative shrink-0">
      <div
        className={cn(
          "flex items-center justify-center rounded-full bg-gradient-to-br from-[hsl(247_82%_66%)] to-[hsl(268_80%_68%)] font-bold text-white shadow-sm",
          size === "md" ? "h-9 w-9 text-xs" : "h-8 w-8 text-[11px]",
        )}
      >
        {initials}
      </div>
      <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-sidebar bg-emerald-500" />
    </div>
  );
}

function ProfileMenu({ collapsed, onChangePassword }: { collapsed: boolean; onChangePassword: () => void }) {
  const { name, email, initials } = useUserInfo();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={cn(
            "flex w-full items-center gap-3 rounded-2xl border border-sidebar-border bg-card text-left transition-colors hover:bg-sidebar-accent",
            collapsed ? "justify-center p-2" : "px-3 py-2.5",
          )}
          title={collapsed ? name : undefined}
        >
          <Avatar initials={initials} />
          {!collapsed && (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold leading-tight text-sidebar-foreground">{name}</p>
                <p className="truncate text-xs leading-tight text-muted-foreground">Online</p>
              </div>
              <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" />
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side={collapsed ? "right" : "bottom"} className="w-60 rounded-xl p-1.5">
        <div className="px-2.5 py-2">
          <p className="text-xs font-bold text-foreground">{name === "Admin" ? "Admin User" : name}</p>
          <p className="truncate text-xs text-muted-foreground">{email}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="cursor-pointer gap-2 rounded-lg">
          <NavLink to="/settings" className="flex items-center">
            <Settings className="h-4 w-4" />
            Settings & Security
          </NavLink>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onChangePassword} className="cursor-pointer gap-2 rounded-lg">
          <Key className="h-4 w-4" />
          Change Password
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={handleLogout}
          className="cursor-pointer gap-2 rounded-lg text-red-600 focus:bg-red-50 focus:text-red-600"
        >
          <LogOut className="h-4 w-4" />
          Logout
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NavRow({ item, active, collapsed, onNavigate, sub = false }: {
  item: NavItem; active: boolean; collapsed: boolean; onNavigate?: () => void; sub?: boolean;
}) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.url}
      end
      onClick={onNavigate}
      title={collapsed ? item.title : undefined}
      className={cn(
        "group flex items-center gap-3 rounded-xl text-sm transition-colors",
        collapsed ? "h-10 justify-center" : sub ? "py-2 pl-3 pr-2" : "px-3 py-2.5",
        active
          ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
          : "text-sidebar-foreground/80 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
      )}
    >
      <Icon className={cn(sub ? "h-[15px] w-[15px]" : "h-[18px] w-[18px]", active ? "text-primary" : "text-sidebar-foreground/70")} />
      {!collapsed && <span className="truncate">{item.title}</span>}
    </NavLink>
  );
}

export function SidebarContents({
  collapsed = false,
  onToggleCollapse,
  onNavigate,
}: {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
}) {
  const location = useLocation();
  const { pathname, search } = location;
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(navGroups.map((g) => [g.key, isGroupActive(g, pathname)])),
  );

  // Auto-expand the group of the page you navigate to.
  useEffect(() => {
    const active = navGroups.find((g) => isGroupActive(g, pathname));
    if (active) setOpenGroups((prev) => (prev[active.key] ? prev : { ...prev, [active.key]: true }));
  }, [pathname]);

  return (
    <div className="flex h-full flex-col">
      {/* Profile */}
      <div className={cn("pb-4", collapsed ? "px-3" : "px-4")}>
        <ProfileMenu collapsed={collapsed} onChangePassword={() => setChangePasswordOpen(true)} />
      </div>

      {/* Navigation */}
      <nav className={cn("flex-1 space-y-1 overflow-y-auto pb-4", collapsed ? "px-3" : "px-4")}>
        <NavRow item={dashboardItem} active={pathname === "/"} collapsed={collapsed} onNavigate={onNavigate} />

        <div className={cn("my-3 border-t border-sidebar-border", collapsed && "mx-1")} />

        {!collapsed && (
          <p className="px-3 pb-1 pt-1 text-xs font-medium text-muted-foreground">Modules</p>
        )}

        {navGroups.map((group) => {
          const groupActive = isGroupActive(group, pathname);
          const open = openGroups[group.key];
          const GroupIcon = group.icon;

          if (collapsed) {
            // Rail: group icon expands the sidebar on that group.
            return (
              <button
                key={group.key}
                type="button"
                title={group.title}
                onClick={() => {
                  setOpenGroups((prev) => ({ ...prev, [group.key]: true }));
                  onToggleCollapse?.();
                }}
                className={cn(
                  "flex h-10 w-full items-center justify-center rounded-xl transition-colors",
                  groupActive ? "bg-sidebar-accent text-primary" : "text-sidebar-foreground/70 hover:bg-sidebar-accent/70",
                )}
              >
                <GroupIcon className="h-[18px] w-[18px]" />
              </button>
            );
          }

          return (
            <div key={group.key}>
              <button
                type="button"
                onClick={() => setOpenGroups((prev) => ({ ...prev, [group.key]: !prev[group.key] }))}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                  groupActive && !open
                    ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/85 hover:bg-sidebar-accent/70",
                )}
                aria-expanded={open}
              >
                <span className={cn("h-2.5 w-2.5 shrink-0 rounded-[3px]", group.dot)} />
                <span className={cn("flex-1 text-left", groupActive && "font-semibold text-sidebar-foreground")}>{group.title}</span>
                <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform duration-200", open && "rotate-180")} />
              </button>
              {open && (
                <div className="ml-[18px] mt-0.5 space-y-0.5 border-l border-sidebar-border pl-2.5">
                  {group.items.map((item) => (
                    <NavRow
                      key={item.url}
                      item={item}
                      sub
                      collapsed={false}
                      active={isItemActive(item.url, pathname, search)}
                      onNavigate={onNavigate}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer */}
      <div className={cn("space-y-3 border-t border-sidebar-border pb-4 pt-3", collapsed ? "px-3" : "px-4")}>
        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          <NavLink
            to="/settings"
            onClick={onNavigate}
            title={collapsed ? "Settings" : undefined}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 rounded-xl text-sm transition-colors",
                collapsed ? "h-10 w-full justify-center" : "flex-1 px-3 py-2.5",
                isActive ? "bg-sidebar-accent font-semibold" : "text-sidebar-foreground/80 hover:bg-sidebar-accent/70",
              )
            }
          >
            <Settings className="h-[18px] w-[18px] text-sidebar-foreground/70" />
            {!collapsed && "Settings"}
          </NavLink>
          {collapsed && <ThemeToggle compact />}
          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          )}
        </div>

        {!collapsed && <ThemeToggle />}

        {!collapsed && (
          <div className="promo-card relative overflow-hidden rounded-2xl p-4 text-white shadow-[0_10px_30px_hsl(250_80%_60%/0.3)]">
            <div className="flex items-center gap-2">
              <img src="/school-logo.png" alt="" className="h-7 w-7 rounded-lg bg-white/90 object-contain p-0.5" />
              <p className="text-base font-extrabold tracking-tight">SVV HI-TECH</p>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-white/85">
              Sri Vinayaga Vidyalaya — admissions, fees, staff and transport in one place.
            </p>
            <NavLink
              to="/admission"
              onClick={onNavigate}
              className="mt-3 inline-flex items-center gap-1 rounded-full bg-[#fff] px-3 py-1.5 text-xs font-semibold text-[hsl(247_60%_40%)] shadow-sm transition-transform hover:-translate-y-0.5"
            >
              <Plus className="h-3.5 w-3.5" /> New Admission
            </NavLink>
            <Sparkles className="absolute -right-2 -top-2 h-16 w-16 text-white/10" />
          </div>
        )}
      </div>

      <ChangePasswordDialog open={changePasswordOpen} onOpenChange={setChangePasswordOpen} />
    </div>
  );
}
