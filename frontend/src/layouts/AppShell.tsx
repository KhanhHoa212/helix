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
  Bell,
  UserRound,
  Menu,
  X,
  ChevronDown,
  LogOut,
  Layers3,
  UserPlus,
  School,
  ListChecks,
  Search,
  ChevronRight,
  ScrollText,
  type LucideIcon,
} from "lucide-react";
import BrandLogo from "@/components/common/BrandLogo";
import { Bot, ClipboardList } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import type { UserRole } from "@/features/auth/types";

type PortalKey = "admin" | "coordinator" | "mentor" | "student" | "hope-school";
interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const navByRole: Record<PortalKey, NavItem[]> = {
  admin: [
    { to: "/admin", label: "Overview", icon: LayoutDashboard },
    { to: "/admin/users", label: "Users", icon: Users },
    { to: "/admin/audit", label: "Audit trail", icon: ScrollText },
    { to: "/admin/timetable", label: "System schedule", icon: CalendarDays },
    { to: "/admin/config", label: "System settings", icon: Settings },
  ],
  coordinator: [
    { to: "/coordinator", label: "Overview", icon: LayoutDashboard },
    { to: "/coordinator/programs", label: "Programs", icon: Layers3 },
    { to: "/coordinator/courses", label: "Courses", icon: BookOpen },
    { to: "/coordinator/classes", label: "Classes", icon: School },
    { to: "/coordinator/enrollment", label: "Enrollment", icon: UserPlus },
    {
      to: "/coordinator/sessions",
      label: "Session Management",
      icon: CalendarDays,
    },
  ],
  mentor: [
    { to: "/mentor", label: "Overview", icon: LayoutDashboard },
    { to: "/mentor/classes", label: "My classes", icon: School },
    { to: "/mentor/timetable", label: "Teaching schedule", icon: CalendarDays },
    { to: "/mentor/materials", label: "Materials", icon: FolderOpen },
    { to: "/mentor/assignments", label: "Assignments", icon: ClipboardCheck },
    { to: "/mentor/grading", label: "Grading", icon: FileCheck2 },
  ],
  student: [
    { to: "/student", label: "Today", icon: LayoutDashboard },
    { to: "/student/courses", label: "Courses", icon: BookOpen },
    {
      to: "/student/learning-profile",
      label: "Learning profile",
      icon: UserRound,
    },
    { to: "/student/sessions", label: "Sessions", icon: CalendarDays },
    { to: "/student/timetable", label: "Weekly schedule", icon: CalendarDays },
    { to: "/student/assignments", label: "Assignments", icon: ListChecks },
  ],
  "hope-school": [
    { to: "/hope-school", label: "Overview", icon: LayoutDashboard },
  ],
};

const roleKeys: Record<UserRole, PortalKey> = {
  Admin: "admin",
  Coordinator: "coordinator",
  Mentor: "mentor",
  Student: "student",
  HopeSchoolRepresentative: "hope-school",
};

export default function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, role: accountRole, logout, getDefaultRouteForRole } = useAuth();
  const role: PortalKey = accountRole ? roleKeys[accountRole] : "student";
  const nav = useMemo(
    () => [
      ...navByRole[role],
      ...(role === "student"
        ? [
            { to: "/student/ai", label: "AI Practice", icon: Bot },
            { to: "/student/assessments", label: "Tests", icon: ClipboardList },
          ]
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
  const activeItem = useMemo(
    () =>
      nav.find(
        (item) =>
          location.pathname === item.to ||
          (item.to !== `/${role}` && location.pathname.startsWith(item.to)),
      ) || nav[0],
    [location.pathname, nav, role],
  );

  const navigateShared = (path: string) => {
    setRoleMenu(false);
    setMobileOpen(false);
    navigate(path);
  };

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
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
  }, [roleMenu]);

  return (
    <div className="app-shell app-shell--header-nav">
      <header className="global-header">
        <div className="global-header__brand-line" />
        <div className="global-header__inner">
          <button
            className="global-header__menu"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
          >
            {mobileOpen ? <X size={21} /> : <Menu size={21} />}
          </button>

          <button
            className="global-header__logo"
            type="button"
            onClick={() => navigate(getDefaultRouteForRole(accountRole))}
            aria-label="Go to overview"
          >
            <BrandLogo compact />
          </button>

          <div
            className="global-header__role"
            aria-label={`${meta.role} workspace`}
          >
            <span>Workspace</span>
            <strong>{meta.shortRole}</strong>
          </div>

          <nav className="global-nav" aria-label="Primary navigation">
            {nav.map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                end={to === `/${role}`}
                className={({ isActive }) => (isActive ? "is-active" : "")}
              >
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="global-header__tools">
            <button
              className={`header-search ${searchOpen ? "is-open" : ""}`}
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Search"
              aria-expanded={searchOpen}
              aria-controls="global-search"
            >
              <Search size={18} />
              <span>Search</span>
              <kbd>⌘ K</kbd>
            </button>
            <button
              className="header-icon"
              onClick={() => navigateShared("/notifications")}
              aria-label="Notifications"
            >
              <Bell size={19} />
              <i />
            </button>
            <div className="header-profile" ref={roleMenuRef}>
              <button
                type="button"
                onClick={() => setRoleMenu((v) => !v)}
                aria-expanded={roleMenu}
                aria-haspopup="menu"
                aria-controls="role-menu"
              >
                <span className="avatar avatar--small">{meta.initials}</span>
                <span className="header-profile__copy">
                  <strong>{meta.name}</strong>
                  <small>{meta.role}</small>
                </span>
                <ChevronDown size={16} />
              </button>
              {roleMenu ? (
                <div
                  className="role-menu role-menu--header"
                  id="role-menu"
                  role="menu"
                >
                  <button onClick={() => navigateShared("/profile")}>
                    <UserRound size={16} />
                    <span>
                      <strong>Profile</strong>
                      <small>Account settings</small>
                    </span>
                  </button>
                  <button
                    onClick={async () => {
                      await logout();
                      navigate("/login", { replace: true });
                    }}
                  >
                    <LogOut size={16} />
                    <span>
                      <strong>Sign out</strong>
                      <small>End this session</small>
                    </span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div
          className={`mobile-nav-panel ${mobileOpen ? "is-open" : ""}`}
          id="mobile-navigation"
          hidden={!mobileOpen}
        >
          <div className="mobile-nav-panel__context">
            <span>{meta.role}</span>
            <strong>{activeItem.label}</strong>
          </div>
          <nav aria-label="Mobile navigation">
            {nav.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === `/${role}`}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => (isActive ? "is-active" : "")}
              >
                <Icon size={19} />
                <span>{label}</span>
                <ChevronRight size={17} />
              </NavLink>
            ))}
            <NavLink to="/notifications" onClick={() => setMobileOpen(false)}>
              <Bell size={19} />
              <span>Notifications</span>
            </NavLink>
            <NavLink to="/profile" onClick={() => setMobileOpen(false)}>
              <UserRound size={19} />
              <span>Profile</span>
              <ChevronRight size={17} />
            </NavLink>
          </nav>
        </div>
      </header>

      {searchOpen ? (
        <div className="search-popover" id="global-search" role="search">
          <Search size={19} />
          <input
            autoFocus
            aria-label="Search HELIX"
            placeholder="Search classes, students, assignments..."
          />
          <button onClick={() => setSearchOpen(false)}>Close</button>
        </div>
      ) : null}

      <div className="app-main">
        <main className="page-content">{children}</main>
      </div>

      {role === "student" ? (
        <nav className="bottom-nav" aria-label="Student navigation">
          {nav.slice(0, 4).map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/student"}
              className={({ isActive }) => (isActive ? "is-active" : "")}
            >
              <Icon size={20} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
