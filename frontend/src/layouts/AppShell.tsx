import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  Settings,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  FolderOpen,
  FileCheck2,
  FileSpreadsheet,
  Bell,
  UserRound,
  Menu,
  X,
  ChevronDown,
  LogOut,
  Layers3,
  School,
  ListChecks,
  Search,
  ChevronRight,
  ScrollText,
  ChartNoAxesCombined,
  type LucideIcon,
  ClipboardList,
  Bot,
} from "lucide-react";
import BrandLogo from "@/components/common/BrandLogo";
import { useQuery } from "@tanstack/react-query";
import { notificationsApi } from "@/features/notifications/api/notificationsApi";
import { useNotificationHub } from "@/features/notifications/hooks/useNotificationHub";
import { useAuth } from "@/features/auth/AuthContext";
import type { UserRole } from "@/features/auth/types";
import { StudentLearningProfileGate } from "@/features/student/components/LearningProfileDialog";
import { cn } from "@/shared/utils/cn";

type PortalKey = "admin" | "coordinator" | "mentor" | "student" | "hope-school";
interface NavSubItem {
  to: string;
  label: string;
  icon?: LucideIcon;
  description?: string;
}

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  children?: NavSubItem[];
}

const navByRole: Record<PortalKey, NavItem[]> = {
  admin: [
    { to: "/admin", label: "Overview", icon: LayoutDashboard },
    {
      to: "/admin/users",
      label: "Users",
      icon: Users,
      children: [
        {
          to: "/admin/users",
          label: "Users list",
          icon: Users,
          description: "Manage accounts, roles, and status",
        },
        {
          to: "/admin/users/import",
          label: "Import students",
          icon: FileSpreadsheet,
          description: "Bulk import student accounts from Excel",
        },
      ],
    },
    { to: "/admin/audit", label: "Audit trail", icon: ScrollText },
    { to: "/admin/import-reviews", label: "Import reviews", icon: FileCheck2 },
    { to: "/admin/timetable", label: "System schedule", icon: CalendarDays },
    { to: "/admin/config", label: "System settings", icon: Settings },
  ],
  coordinator: [
    { to: "/coordinator", label: "Overview", icon: LayoutDashboard },
    { to: "/coordinator/programs", label: "Programs", icon: Layers3 },
    { to: "/coordinator/courses", label: "Courses", icon: BookOpen },
    { to: "/coordinator/classes", label: "Classes", icon: School },
    { to: "/coordinator/materials", label: "Materials", icon: FolderOpen },
    {
      to: "/coordinator/import-reviews",
      label: "Import reviews",
      icon: FileCheck2,
    },
    {
      to: "/coordinator/sessions",
      label: "Sessions",
      icon: CalendarDays,
    },
    {
      to: "/coordinator/monitoring",
      label: "Monitoring",
      icon: ChartNoAxesCombined,
    },
    {
      to: "/coordinator/assessments",
      label: "Placement test",
      icon: ClipboardList,
      children: [
        {
          to: "/coordinator/assessments",
          label: "Manage tests",
          icon: ClipboardList,
          description: "Create tests, configure question bank, and publish",
        },
        {
          to: "/coordinator/assessments/results",
          label: "Placement results",
          icon: ClipboardCheck,
          description: "View student scores and CEFR level placements",
        },
      ],
    },
  ],
  mentor: [
    { to: "/mentor", label: "Overview", icon: LayoutDashboard },
    { to: "/mentor/classes", label: "My classes", icon: School },
    {
      to: "/mentor/exercise-library",
      label: "Exercise library",
      icon: BookOpen,
    },
    { to: "/mentor/timetable", label: "Teaching schedule", icon: CalendarDays },
    { to: "/mentor/materials", label: "Materials", icon: FolderOpen },
    { to: "/mentor/assignments", label: "Assignments", icon: ClipboardCheck },
    { to: "/mentor/grading", label: "Grading", icon: FileCheck2 },
  ],
  student: [
    { to: "/student", label: "Today", icon: LayoutDashboard },
    { to: "/student/courses", label: "Courses", icon: BookOpen },
    { to: "/student/timetable", label: "Schedule", icon: CalendarDays },
    { to: "/student/assignments", label: "Assignments", icon: ListChecks },
    { to: "/student/grades", label: "Grades", icon: ClipboardCheck },
  ],
  "hope-school": [
    { to: "/hope-school-rep", label: "Overview", icon: LayoutDashboard },
    {
      to: "/hope-school-rep/import/history",
      label: "Student imports",
      icon: FileSpreadsheet,
      children: [
        {
          to: "/hope-school-rep/import",
          label: "Import students",
          icon: FileSpreadsheet,
          description: "Submit a student list for review",
        },
        {
          to: "/hope-school-rep/import/history",
          label: "Import history",
          icon: ClipboardCheck,
          description: "Track submitted lists and decisions",
        },
      ],
    },
  ],
};

const roleKeys: Record<UserRole, PortalKey> = {
  Admin: "admin",
  Coordinator: "coordinator",
  Mentor: "mentor",
  Student: "student",
  HopeSchoolRepresentative: "hope-school",
};

export default function AppShell({
  children,
  containedContent = false,
}: {
  children: ReactNode;
  containedContent?: boolean;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, role: accountRole, logout, getDefaultRouteForRole } = useAuth();
  const role: PortalKey = accountRole ? roleKeys[accountRole] : "student";
  const nav = useMemo(
    () => [
      ...navByRole[role],
      ...(role === "student"
        ? [{ to: "/student/ai", label: "AI Practice", icon: Bot }]
        : []),
    ],
    [role],
  );
  const initials = (user?.fullName || user?.email || "User")
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const meta = {
    name: user?.fullName || user?.email || "HELIX user",
    role: accountRole || "User",
    shortRole:
      accountRole === "HopeSchoolRepresentative"
        ? "Hope School"
        : accountRole || "User",
    initials,
  };
  const [mobileOpen, setMobileOpen] = useState(false);
  const [roleMenu, setRoleMenu] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const roleMenuRef = useRef<HTMLDivElement>(null);
  const rootPath = nav[0]?.to;
  const activeItem = useMemo(
    () =>
      nav.find(
        (item) =>
          location.pathname === item.to ||
          (item.to !== rootPath && location.pathname.startsWith(item.to)) ||
          ((item.to === "/student/timetable" || item.to === "/student/sessions") &&
            (location.pathname === "/student/timetable" ||
              location.pathname === "/student/sessions")) ||
          Boolean(
            item.children?.some(
              (child) =>
                location.pathname === child.to ||
                location.pathname.startsWith(child.to),
            ),
          )
      ) || nav[0],
    [location.pathname, nav, rootPath],
  );

  useNotificationHub();

  const { data: unreadNotificationsCount = 0 } = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: () => notificationsApi.getUnreadCount(),
    enabled: Boolean(user),
    refetchInterval: 30000,
  });

  const navigateShared = (path: string) => {
    setRoleMenu(false);
    setMobileOpen(false);
    navigate(path);
  };

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        if (role === "coordinator") return;
        event.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (event.key === "Escape") {
        setMobileOpen(false);
        setRoleMenu(false);
        setSearchOpen(false);
      }
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (
        roleMenu &&
        event.target instanceof Node &&
        !roleMenuRef.current?.contains(event.target)
      )
        setRoleMenu(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [roleMenu, role]);

  return (
    <div
      className={cn(
        "bg-canvas",
        containedContent
          ? "flex h-dvh flex-col overflow-hidden"
          : "min-h-screen",
      )}
    >
      <header className="sticky top-0 z-[60] shrink-0 border-b border-line bg-white/[0.98]">
        <div className="relative h-1 bg-brand-600 after:block after:h-1 after:w-[94px] after:bg-accent-600 after:content-['']" />
        <div className="mx-auto flex h-[74px] w-full max-w-[min(1530px,100vw)] items-center gap-6 px-[clamp(20px,3vw,48px)] max-xl:gap-[15px] max-xl:px-[22px] max-[1080px]:h-[66px] max-[400px]:gap-2 max-[400px]:px-3">
          <button
            className="hidden h-[38px] w-[38px] place-items-center border-0 bg-transparent text-brand-900 max-[1080px]:grid"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
          >
            {mobileOpen ? <X size={21} /> : <Menu size={21} />}
          </button>

          <button
            className="flex items-center border-0 bg-transparent p-0"
            type="button"
            onClick={() => navigate(getDefaultRouteForRole(accountRole))}
            aria-label="Go to overview"
          >
            <BrandLogo compact />
          </button>

          <div
            className="grid min-w-[86px] gap-px border-l border-line pl-[21px] leading-[1.1] max-xl:hidden"
            aria-label={`${meta.role} workspace`}
          >
            <span className="text-[9px] font-bold uppercase tracking-[0.1em] text-ink-subtle">
              Workspace
            </span>
            <strong className="text-xs text-brand-900">{meta.shortRole}</strong>
          </div>

          <nav
            className="ml-2.5 flex self-stretch items-stretch gap-1 max-xl:ml-0 max-[1080px]:hidden"
            aria-label="Primary navigation"
          >
            {nav.map((item) => {
              const hasChildren = Boolean(
                item.children && item.children.length > 0,
              );
              const isRoot = item.to === rootPath;
              const isItemActive =
                location.pathname === item.to ||
                (item.to === "/coordinator" &&
                  location.pathname === "/coordinator/dashboard-preview") ||
                (!isRoot && location.pathname.startsWith(item.to)) ||
                ((item.to === "/student/timetable" || item.to === "/student/sessions") &&
                  (location.pathname === "/student/timetable" ||
                    location.pathname === "/student/sessions")) ||
                Boolean(
                  hasChildren &&
                    item.children?.some(
                      (child) =>
                        location.pathname === child.to ||
                        location.pathname.startsWith(child.to),
                    ),
                );

              if (hasChildren) {
                return (
                  <div
                    key={item.to}
                    className="group relative flex items-stretch"
                  >
                    <NavLink
                      to={item.to}
                      end={false}
                      className={({ isActive }) =>
                        cn(
                          "relative flex min-w-[86px] items-center justify-center gap-1 whitespace-nowrap px-3.5 text-[13px] font-semibold text-ink-muted no-underline transition-colors hover:bg-brand-50 hover:text-brand-800 max-xl:min-w-[72px] max-xl:px-2.5",
                          (isActive || isItemActive) &&
                            "font-extrabold text-brand-900 after:absolute after:inset-x-3.5 after:bottom-[-1px] after:h-1 after:bg-brand-600 after:content-['']",
                        )
                      }
                    >
                      <span>{item.label}</span>
                      <ChevronDown
                        size={13}
                        className="text-ink-subtle transition-transform duration-200 group-hover:rotate-180"
                      />
                    </NavLink>

                    {/* Dropdown Menu on hover */}
                    <div className="invisible pointer-events-none absolute left-0 top-[calc(100%-2px)] z-50 min-w-[270px] rounded-xl border border-line bg-white p-1.5 opacity-0 shadow-xl ring-1 ring-black/5 transition-all duration-150 group-hover:visible group-hover:pointer-events-auto group-hover:opacity-100">
                      <div className="border-b border-line/60 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
                        {item.label} Actions
                      </div>
                      <div className="mt-1 space-y-0.5">
                        {item.children?.map((child) => {
                          const isChildActive =
                            location.pathname === child.to ||
                            location.pathname.startsWith(`${child.to}/`);
                          const ChildIcon = child.icon || item.icon;
                          return (
                            <NavLink
                              key={child.to}
                              to={child.to}
                              end={
                                child.to === "/hope-school-rep/import" ||
                                child.to === "/coordinator/assessments"
                              }
                              className={cn(
                                "group/item flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-xs no-underline transition-colors hover:bg-brand-50/80",
                                isChildActive
                                  ? "bg-brand-50 font-bold text-brand-900"
                                  : "text-ink hover:text-brand-900",
                              )}
                            >
                              <div
                                className={cn(
                                  "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-brand-700 transition-colors",
                                  isChildActive
                                    ? "border-brand-300 bg-brand-100"
                                    : "border-line bg-surface group-hover/item:border-brand-300 group-hover/item:bg-white",
                                )}
                              >
                                <ChildIcon size={14} />
                              </div>
                              <div>
                                <div className="text-[13px] font-bold leading-tight">
                                  {child.label}
                                </div>
                                {child.description && (
                                  <div className="mt-0.5 text-[11px] font-normal leading-tight text-ink-muted">
                                    {child.description}
                                  </div>
                                )}
                              </div>
                            </NavLink>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              }
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={isRoot}
                  className={({ isActive }) =>
                    cn(
                      "relative flex min-w-[86px] items-center justify-center whitespace-nowrap px-3.5 text-[13px] font-semibold text-ink-muted no-underline hover:bg-brand-50 hover:text-brand-800 max-xl:min-w-[72px] max-xl:px-2.5",
                      (isActive || isItemActive) &&
                        "font-extrabold text-brand-900 after:absolute after:inset-x-3.5 after:bottom-[-1px] after:h-1 after:bg-brand-600 after:content-['']",
                    )
                  }
                >
                  {item.label}
                </NavLink>
              );
            })}
          </nav>

          <div className="ml-auto flex min-w-0 items-center gap-[7px]">
            {role !== "coordinator" && (
              <button
                className={cn(
                  "flex min-h-[38px] min-w-32 items-center gap-2 rounded-[3px] border border-line bg-surface-muted px-[9px] pl-[11px] text-xs text-ink-muted hover:border-brand-500 hover:bg-brand-50 hover:text-brand-900 max-xl:w-[39px] max-xl:min-w-[39px] max-xl:justify-center max-xl:p-0 max-xl:[&>kbd]:hidden max-xl:[&>span]:hidden",
                  searchOpen && "border-brand-500 bg-brand-50 text-brand-900",
                )}
                type="button"
                onClick={() => setSearchOpen((v) => !v)}
                aria-label="Search"
                aria-expanded={searchOpen}
                aria-controls="global-search"
              >
                <Search size={18} />
                <span>Search</span>
                <kbd className="ml-auto rounded-sm border border-line-dark bg-white px-[5px] py-0.5 font-sans text-[10px] leading-[1.2] text-ink-subtle">
                  Ctrl K
                </kbd>
              </button>
            )}
            <button
              className="relative grid h-[39px] w-[39px] place-items-center rounded-[3px] border border-transparent bg-transparent text-ink-muted hover:bg-brand-50 hover:text-brand-800 cursor-pointer"
              onClick={() => navigateShared("/notifications")}
              aria-label={`Notifications${unreadNotificationsCount > 0 ? ` (${unreadNotificationsCount} unread)` : ""}`}
            >
              <Bell size={19} />
              {unreadNotificationsCount > 0 && (
                <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold text-white shadow-xs">
                  {unreadNotificationsCount > 99
                    ? "99+"
                    : unreadNotificationsCount}
                </span>
              )}
            </button>
            <div className="relative" ref={roleMenuRef}>
              <button
                className="grid h-[46px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-[9px] border-0 bg-transparent py-1 pl-[7px] text-left text-ink hover:bg-brand-50"
                type="button"
                onClick={() => setRoleMenu((v) => !v)}
                aria-expanded={roleMenu}
                aria-haspopup="menu"
                aria-controls="role-menu"
              >
                <span className="inline-grid h-[31px] w-[31px] shrink-0 place-items-center rounded-full bg-brand-100 text-[10px] font-extrabold text-brand-900">
                  {meta.initials}
                </span>
                <span className="grid min-w-0 max-[1080px]:hidden">
                  <strong className="max-w-[126px] overflow-hidden text-ellipsis whitespace-nowrap text-[11px]">
                    {meta.name}
                  </strong>
                  <small className="mt-[3px] text-[9px] text-ink-subtle">
                    {meta.role}
                  </small>
                </span>
                <ChevronDown size={16} />
              </button>
              {roleMenu ? (
                <div
                  className="absolute right-0 top-[54px] grid w-[286px] gap-0.5 rounded-sm border border-line bg-white p-2.5 text-ink shadow-md"
                  id="role-menu"
                  role="menu"
                >
                  <button
                    className="grid min-h-12 grid-cols-[auto_1fr_auto] items-center gap-[9px] rounded-[3px] border-0 bg-transparent px-[9px] py-2 text-left text-xs text-ink-muted hover:bg-brand-50 hover:text-brand-900"
                    onClick={() => navigateShared("/profile")}
                  >
                    <UserRound size={16} />
                    <span className="grid gap-0.5">
                      <strong className="text-xs">Profile</strong>
                      <small className="text-[10px] text-ink-subtle">
                        Account settings
                      </small>
                    </span>
                  </button>
                  {accountRole === "Student" && (
                    <button
                      className="grid min-h-12 grid-cols-[auto_1fr_auto] items-center gap-[9px] rounded-[3px] border-0 bg-transparent px-[9px] py-2 text-left text-xs text-ink-muted hover:bg-brand-50 hover:text-brand-900"
                      onClick={() =>
                        navigateShared("/student/learning-profile")
                      }
                    >
                      <BookOpen size={16} />
                      <span className="grid gap-0.5">
                        <strong className="text-xs">Learning profile</strong>
                        <small className="text-[10px] text-ink-subtle">
                          Study goals & preferences
                        </small>
                      </span>
                    </button>
                  )}
                  <button
                    className="grid min-h-12 grid-cols-[auto_1fr_auto] items-center gap-[9px] rounded-[3px] border-0 bg-transparent px-[9px] py-2 text-left text-xs text-ink-muted hover:bg-brand-50 hover:text-brand-900"
                    onClick={async () => {
                      await logout();
                      navigate("/login", { replace: true });
                    }}
                  >
                    <LogOut size={16} />
                    <span className="grid gap-0.5">
                      <strong className="text-xs">Sign out</strong>
                      <small className="text-[10px] text-ink-subtle">
                        End this session
                      </small>
                    </span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div
          className={cn(
            "absolute inset-x-0 top-[70px] hidden max-h-0 overflow-hidden border-b border-line bg-white opacity-0 shadow-md transition-[max-height,opacity] duration-200 max-[1080px]:block",
            mobileOpen &&
              "max-h-[calc(100vh-70px)] overflow-y-auto opacity-100",
          )}
          id="mobile-navigation"
          hidden={!mobileOpen}
        >
          <div className="grid gap-1 bg-brand-700 px-[22px] py-[17px] text-white">
            <span className="text-[10px] uppercase tracking-[0.1em] text-white/70">
              {meta.role}
            </span>
            <strong>{activeItem.label}</strong>
          </div>
          <nav
            className="grid px-4 pb-[18px] pt-2"
            aria-label="Mobile navigation"
          >
            {nav.map(({ to, label, icon: Icon, children }) => {
              const hasChildren = Boolean(children && children.length > 0);
              const isRoot = to === rootPath;
              const isItemActive =
                location.pathname === to ||
                (!isRoot && location.pathname.startsWith(to)) ||
                ((to === "/student/timetable" || to === "/student/sessions") &&
                  (location.pathname === "/student/timetable" ||
                    location.pathname === "/student/sessions")) ||
                Boolean(
                  hasChildren &&
                    children?.some(
                      (c) =>
                        location.pathname === c.to ||
                        location.pathname.startsWith(c.to),
                    ),
                );

              return (
                <div key={to} className="border-b border-line">
                  <NavLink
                    to={to}
                    end={isRoot}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        "grid min-h-[51px] grid-cols-[auto_1fr_auto] items-center gap-3 px-[7px] text-sm font-bold text-ink-muted no-underline",
                        (isActive || isItemActive) && "text-brand-800",
                      )
                    }
                  >
                    <Icon size={19} />
                    <span>{label}</span>
                    <ChevronRight size={17} />
                  </NavLink>
                  {hasChildren && (
                    <div className="bg-slate-50/70 pb-1">
                      {children?.map((child) => (
                        <NavLink
                          key={child.to}
                          to={child.to}
                          end={
                            child.to === "/hope-school-rep/import" ||
                            child.to === "/coordinator/assessments"
                          }
                          onClick={() => setMobileOpen(false)}
                          className={({ isActive }) =>
                            cn(
                              "flex items-center gap-2.5 py-2 pl-9 pr-3 text-xs font-semibold text-ink-muted no-underline hover:text-brand-800",
                              (isActive ||
                                location.pathname === child.to ||
                                location.pathname.startsWith(`${child.to}/`)) &&
                                "bg-brand-100/50 font-bold text-brand-900",
                            )
                          }
                        >
                          {child.icon ? <child.icon size={15} /> : null}
                          <span>{child.label}</span>
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <NavLink
              className="grid min-h-[51px] grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-line px-[7px] text-sm font-bold text-ink-muted no-underline"
              to="/notifications"
              onClick={() => setMobileOpen(false)}
            >
              <div className="relative">
                <Bell size={19} />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-rose-600 px-0.5 text-[9px] font-bold text-white">
                    {unreadNotificationsCount > 99
                      ? "99+"
                      : unreadNotificationsCount}
                  </span>
                )}
              </div>
              <span>Notifications</span>
              {unreadNotificationsCount > 0 && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
                  {unreadNotificationsCount} unread
                </span>
              )}
            </NavLink>
            {accountRole === "Student" && (
              <NavLink
                className="grid min-h-[51px] grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-line px-[7px] text-sm font-bold text-ink-muted no-underline"
                to="/student/learning-profile"
                onClick={() => setMobileOpen(false)}
              >
                <BookOpen size={19} />
                <span>Learning profile</span>
                <ChevronRight size={17} />
              </NavLink>
            )}
            <NavLink
              className="grid min-h-[51px] grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-line px-[7px] text-sm font-bold text-ink-muted no-underline"
              to="/profile"
              onClick={() => setMobileOpen(false)}
            >
              <UserRound size={19} />
              <span>Profile</span>
              <ChevronRight size={17} />
            </NavLink>
          </nav>
        </div>
      </header>

      {searchOpen ? (
        <div
          className="fixed left-1/2 top-[88px] z-[70] grid min-h-16 w-[min(720px,calc(100%-32px))] -translate-x-1/2 grid-cols-[auto_1fr_auto] items-center gap-3 border border-brand-500 border-t-4 border-t-brand-600 bg-white py-2.5 pl-[18px] pr-3 shadow-md [&>svg]:text-brand-700"
          id="global-search"
          role="search"
        >
          <Search size={19} />
          <input
            autoFocus
            className="min-h-10 border-0 p-0 text-base shadow-none focus:ring-0"
            aria-label="Search HELIX"
            placeholder="Search classes, students, assignments..."
          />
          <button
            className="border-0 bg-surface-muted px-3 py-[9px] font-bold text-ink-muted"
            onClick={() => setSearchOpen(false)}
          >
            Close
          </button>
        </div>
      ) : null}

      <div className={containedContent ? "min-h-0 flex-1" : "min-h-screen"}>
        <main
          className={
            containedContent
              ? "h-full min-h-0 w-full"
              : "w-full px-[clamp(22px,3.2vw,52px)] pb-[78px] pt-[38px] max-[1080px]:pt-7 max-md:px-4 max-md:pb-[90px]"
          }
        >
          {children}
        </main>
      </div>

      {role === "student" ? (
        <nav
          className="fixed inset-x-0 bottom-0 z-40 hidden min-h-[65px] grid-cols-4 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] max-md:grid"
          aria-label="Student navigation"
        >
          {nav.slice(0, 4).map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/student"}
              className={({ isActive }) =>
                cn(
                  "relative grid place-content-center justify-items-center gap-1 text-[9px] font-bold text-ink-subtle no-underline",
                  isActive &&
                    "text-brand-800 before:absolute before:top-0 before:h-[3px] before:w-7 before:bg-brand-700 before:content-['']",
                )
              }
            >
              <Icon size={20} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      ) : null}

      {accountRole === "Student" ? <StudentLearningProfileGate /> : null}
    </div>
  );
}
