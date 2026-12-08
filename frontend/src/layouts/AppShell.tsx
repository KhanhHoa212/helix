import type { TFunction } from "i18next";
import { useTranslation } from "@/shared/i18n";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  GraduationCap,
  Bell,
  LayoutDashboard,
  Users,
  Settings,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  FolderOpen,
  FileCheck2,
  FileSpreadsheet,
  UserRound,
  Menu,
  X,
  ChevronDown,
  LogOut,
  Layers3,
  School,
  Search,
  ChevronRight,
  ScrollText,
  Fish,
  PanelLeftClose,
  PanelLeftOpen,
  type LucideIcon,
  ClipboardList,
} from "lucide-react";
import BrandLogo from "@/components/common/BrandLogo";
import AppearanceSelector from "@/components/common/AppearanceSelector";
import FullscreenToggle from "@/components/common/FullscreenToggle";
import LanguageSelector from "@/components/common/LanguageSelector";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { notificationsApi } from "@/features/notifications/api/notificationsApi";
import { notificationKeys } from "@/features/notifications/api/notificationKeys";
import { useNotificationHub } from "@/features/notifications/hooks/useNotificationHub";
import { NotificationPopover } from "@/features/notifications/components/NotificationPopover";
import { NotificationErrorBoundary } from "@/features/notifications/components/NotificationErrorBoundary";
import { useAuth } from "@/features/auth/AuthContext";
import ClassAssistantDock from "@/features/class-assistant/components/ClassAssistantDock";
import GlobalPhinDock from "@/features/phin-dock/GlobalPhinDock";
import { invalidateAcademicOperations } from "@/features/coordinator/queryKeys";
import { useAcademicCalendarRefresh } from "@/features/coordinator/hooks/useAcademicCalendarRefresh";
import type { UserRole } from "@/features/auth/types";
import {
  readNumericLayoutPreference,
  useNavLayout,
  writeNumericLayoutPreference,
} from "@/shared/ui/layoutPreferences";
import { cn } from "@/shared/utils/cn";

const SIDEBAR_COLLAPSE_STORAGE_KEY = "helix.ui.sidebarCollapsed";

type PortalKey = "admin" | "coordinator" | "mentor" | "student" | "hope-school";
interface NavSubItem {
  to: string;
  label: string;
  icon?: LucideIcon;
  description?: string;
  tags?: string[];
  accent?: "sky" | "blue" | "indigo" | "teal" | "amber" | "emerald" | "purple";
}

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  children?: NavSubItem[];
}

function buildNavigation(
  t: TFunction<"navigation">,
): Record<PortalKey, NavItem[]> {
  return {
    admin: [
      { to: "/admin", label: t("overview"), icon: LayoutDashboard },
      {
        to: "/admin/users",
        label: t("usersAccess"),
        icon: Users,
        children: [
          {
            to: "/admin/users",
            label: t("usersList"),
            icon: Users,
            description: t("usersDescription"),
            accent: "sky",
          },
          {
            to: "/admin/users/import",
            label: t("importStudents"),
            icon: FileSpreadsheet,
            description: t("bulkImportDescription"),
            accent: "teal",
          },
        ],
      },
      {
        to: "/admin/academic/programs",
        label: t("academic"),
        icon: GraduationCap,
        children: [
          {
            to: "/admin/academic/programs",
            label: t("programs"),
            icon: Layers3,
            description: t("adminProgramsDescription"),
            accent: "sky",
          },
          {
            to: "/admin/academic/courses",
            label: t("courses"),
            icon: BookOpen,
            description: t("adminCoursesDescription"),
            accent: "teal",
          },
          {
            to: "/admin/academic/classes",
            label: t("classes"),
            icon: School,
            description: t("adminClassesDescription"),
            accent: "indigo",
          },
        ],
      },
      {
        to: "/admin/monitoring",
        label: t("systemAudit"),
        icon: Settings,
        children: [
          {
            to: "/admin/monitoring",
            label: t("systemMonitoring"),
            icon: Activity,
            description: t("monitoringDescription"),
            accent: "sky",
          },
          {
            to: "/admin/audit",
            label: t("auditTrail"),
            icon: ScrollText,
            description: t("auditDescription"),
            accent: "blue",
          },
          {
            to: "/admin/import-reviews",
            label: t("importReviews"),
            icon: FileCheck2,
            description: t("importReviewsDescription"),
            accent: "purple",
          },
          {
            to: "/admin/timetable",
            label: t("systemSchedule"),
            icon: CalendarDays,
            description: t("scheduleDescription"),
            accent: "indigo",
          },
        ],
      },
    ],
    coordinator: [
      { to: "/coordinator", label: t("overview"), icon: LayoutDashboard },
      {
        to: "/coordinator/programs",
        label: t("curriculum"),
        icon: BookOpen,
        children: [
          {
            to: "/coordinator/programs",
            label: t("programs"),
            icon: Layers3,
            description: t("programsDescription"),
            accent: "indigo",
          },
          {
            to: "/coordinator/courses",
            label: t("courses"),
            icon: BookOpen,
            description: t("coursesDescription"),
            accent: "sky",
          },
          {
            to: "/coordinator/materials",
            label: t("materials"),
            icon: FolderOpen,
            description: t("materialsDescription"),
            accent: "teal",
          },
        ],
      },
      {
        to: "/coordinator/classes",
        label: t("operations"),
        icon: School,
        children: [
          {
            to: "/coordinator/classes",
            label: t("classes"),
            icon: School,
            description: t("classesDescription"),
            accent: "sky",
          },
          {
            to: "/coordinator/sessions",
            label: t("sessions"),
            icon: CalendarDays,
            description: t("sessionsDescription"),
            accent: "blue",
          },
          {
            to: "/coordinator/import-reviews",
            label: t("importReviews"),
            icon: FileCheck2,
            description: t("reviewPendingDescription"),
            accent: "purple",
          },
        ],
      },
      {
        to: "/coordinator/monitoring",
        label: t("monitoring"),
        icon: Activity,
      },
      {
        to: "/coordinator/assessments",
        label: t("placementTest"),
        icon: ClipboardList,
        children: [
          {
            to: "/coordinator/assessments",
            label: t("manageTests"),
            icon: ClipboardList,
            description: t("testsDescription"),
            tags: [t("reading"), t("writing"), t("listening"), t("speaking")],
            accent: "amber",
          },
          {
            to: "/coordinator/assessments/results",
            label: t("placementResults"),
            icon: ClipboardCheck,
            description: t("resultsDescription"),
            accent: "emerald",
          },
        ],
      },
    ],
    mentor: [
      { to: "/mentor", label: t("overview"), icon: LayoutDashboard },
      {
        to: "/mentor/classes",
        label: t("classroom"),
        icon: School,
        children: [
          {
            to: "/mentor/classes",
            label: t("myClasses"),
            icon: School,
            description: t("mentorClassesDescription"),
            accent: "sky",
          },
          {
            to: "/mentor/timetable",
            label: t("teachingSchedule"),
            icon: CalendarDays,
            description: t("teachingScheduleDescription"),
            accent: "blue",
          },
        ],
      },
      {
        to: "/mentor/materials",
        label: t("curriculum"),
        icon: BookOpen,
        children: [
          {
            to: "/mentor/materials",
            label: t("classMaterials"),
            icon: FolderOpen,
            description: t("classMaterialsDescription"),
            accent: "teal",
          },
        ],
      },
      {
        to: "/mentor/assignments",
        label: t("assessment"),
        icon: ClipboardCheck,
        children: [
          {
            to: "/mentor/assignments",
            label: t("assignments"),
            icon: ClipboardCheck,
            description: t("assignmentsDescription"),
            accent: "amber",
          },
          {
            to: "/mentor/grading",
            label: t("gradingFeedback"),
            icon: FileCheck2,
            description: t("gradingDescription"),
            accent: "emerald",
          },
        ],
      },
      {
        to: "/mentor/monitoring",
        label: t("monitoring"),
        icon: Activity,
      },
    ],
    student: [
      { to: "/student", label: t("overview"), icon: LayoutDashboard },
      { to: "/student/learning", label: t("learningHub"), icon: BookOpen },
      { to: "/student/pond", label: t("dolphinPond"), icon: Fish },
      {
        to: "/student/courses",
        label: t("classroom"),
        icon: School,
        children: [
          {
            to: "/student/courses",
            label: t("myClasses"),
            icon: School,
            description: t("studentClassesDescription"),
            accent: "sky",
          },
          {
            to: "/student/timetable",
            label: t("classSchedule"),
            icon: CalendarDays,
            description: t("studentScheduleDescription"),
            accent: "blue",
          },
        ],
      },
      {
        to: "/student/proficiency",
        label: t("profile"),
        icon: UserRound,
        children: [
          {
            to: "/student/proficiency",
            label: t("learningProfileTitle"),
            icon: UserRound,
            description: t("profileDescription"),
            tags: ["Profile", "Goals"],
            accent: "indigo",
          },
        ],
      },
    ],
    "hope-school": [
      { to: "/hope-school-rep", label: t("overview"), icon: LayoutDashboard },
      {
        to: "/hope-school-rep/classes",
        label: t("hopeClasses"),
        icon: GraduationCap,
      },
      { to: "/hope-school-rep/students", label: t("students"), icon: Users },
      {
        to: "/hope-school-rep/import/history",
        label: t("hopeStudentLists"),
        icon: FileSpreadsheet,
        children: [
          {
            to: "/hope-school-rep/import",
            label: t("hopeSubmitList"),
            icon: FileSpreadsheet,
            description: t("submitImportDescription"),
            accent: "teal",
          },
          {
            to: "/hope-school-rep/import/history",
            label: t("hopeSubmissionHistory"),
            icon: ClipboardCheck,
            description: t("importHistoryDescription"),
            accent: "blue",
          },
        ],
      },
      {
        to: "/hope-school-rep/monitoring",
        label: t("monitoring"),
        icon: Activity,
      },
    ],
  };
}

const roleKeys: Record<UserRole, PortalKey> = {
  Admin: "admin",
  Coordinator: "coordinator",
  Mentor: "mentor",
  Student: "student",
  HopeSchoolRepresentative: "hope-school",
};

function isStudentClassContent(pathname: string) {
  return [
    "/student/classes/",
    "/student/assignments/",
    "/student/grades/",
  ].some((prefix) => pathname.startsWith(prefix));
}

/** Self-study is opened from the Learning Hub and has no entry of its own, so the hub's entry stays lit. */
function isPartOfLearningHub(itemTo: string, pathname: string) {
  return (
    itemTo === "/student/learning" && pathname.startsWith("/student/self-study")
  );
}

function isChildItemActive(
  pathname: string,
  childTo: string,
  siblingChildren?: Array<{ to: string }>,
): boolean {
  if (childTo === "/student/courses" && isStudentClassContent(pathname))
    return true;
  if (pathname === childTo) return true;
  if (!pathname.startsWith(`${childTo}/`)) return false;
  const hasMoreSpecificSibling = siblingChildren?.some(
    (sibling) =>
      sibling.to !== childTo &&
      (pathname === sibling.to || pathname.startsWith(`${sibling.to}/`)) &&
      sibling.to.length > childTo.length,
  );
  return !hasMoreSpecificSibling;
}

function readSidebarCollapsed(): boolean {
  return (
    readNumericLayoutPreference(SIDEBAR_COLLAPSE_STORAGE_KEY, 0, 0, 1) === 1
  );
}

/** Collapsible left navigation mirroring AdminLayout's sidebar for any role that selects Sidebar mode. */
function AppSidebarNav({
  nav,
  pathname,
  collapsed,
  onNavigate,
}: {
  nav: NavItem[];
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const rootPath = nav[0]?.to;
  const flatItems = useMemo(
    () =>
      nav.flatMap((item) =>
        item.children && item.children.length > 0
          ? item.children.map((child) => ({ to: child.to }))
          : [{ to: item.to }],
      ),
    [nav],
  );

  const renderLink = (
    item: { to: string; label: string; icon: LucideIcon },
    active: boolean,
  ) => {
    const Icon = item.icon;
    return (
      <Link
        key={item.to}
        to={item.to}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        aria-label={collapsed ? item.label : undefined}
        title={collapsed ? item.label : undefined}
        className={cn(
          "relative flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] no-underline transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 motion-reduce:transition-none",
          collapsed && "justify-center px-0",
          active
            ? "bg-brand-50 font-semibold text-brand-800"
            : "font-medium text-ink-muted hover:bg-slate-50 hover:text-ink",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "sidebar-active-rail absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-full bg-brand-600 transition-opacity motion-reduce:transition-none",
            active ? "opacity-100" : "opacity-0",
          )}
        />
        <Icon size={17} className="shrink-0" aria-hidden="true" />
        <span className={cn("min-w-0 truncate", collapsed && "sr-only")}>
          {item.label}
        </span>
      </Link>
    );
  };

  const isSidebarRouteActive = (
    targetTo: string,
    siblings: Array<{ to: string }>,
    isRoot: boolean,
  ) => {
    if (targetTo === "/student/courses" && isStudentClassContent(pathname)) {
      return true;
    }
    if (isPartOfLearningHub(targetTo, pathname)) {
      return true;
    }
    if (
      (targetTo === "/student/timetable" || targetTo === "/student/sessions") &&
      (pathname === "/student/timetable" || pathname === "/student/sessions")
    ) {
      return true;
    }
    if (isRoot) return pathname === targetTo;
    return isChildItemActive(pathname, targetTo, siblings);
  };

  return (
    <div className="space-y-1">
      {nav.map((item) => {
        const hasChildren = Boolean(item.children && item.children.length > 0);
        if (!hasChildren) {
          const isRoot = item.to === rootPath;
          const active = isSidebarRouteActive(item.to, flatItems, isRoot);
          return renderLink(item, active);
        }

        return (
          <section key={item.to + item.label} className="pt-3">
            {collapsed ? (
              <div
                aria-hidden="true"
                className="mx-3 mb-2 border-t border-line"
              />
            ) : (
              <h2 className="mb-1 px-2.5 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
                {item.label}
              </h2>
            )}
            <div className="space-y-0.5">
              {item.children?.map((child) =>
                renderLink(
                  {
                    to: child.to,
                    label: child.label,
                    icon: child.icon || item.icon,
                  },
                  isSidebarRouteActive(child.to, item.children ?? [], false),
                ),
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

// Keep pointer-driven navigation updates local; they must not rerender the page shell.
function DesktopNavigation({ nav }: { nav: NavItem[] }) {
  const { t } = useTranslation("navigation");
  const location = useLocation();
  const rootPath = nav[0]?.to;
  const navRef = useRef<HTMLElement>(null);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);
  const dropdownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearDropdownTimer = () => {
    if (dropdownTimerRef.current) {
      clearTimeout(dropdownTimerRef.current);
      dropdownTimerRef.current = null;
    }
  };
  const closeDropdown = () => {
    clearDropdownTimer();
    setActiveDropdown(null);
    setHoveredItem(null);
  };
  const handleDropdownEnter = (to: string, open = true) => {
    clearDropdownTimer();
    setHoveredItem(to);
    setActiveDropdown(open ? to : null);
  };
  const handleDropdownLeave = () => {
    clearDropdownTimer();
    dropdownTimerRef.current = setTimeout(() => {
      if (!navRef.current?.contains(document.activeElement)) {
        setActiveDropdown(null);
        setHoveredItem(null);
      }
    }, 150);
  };
  useEffect(() => {
    const dismiss = (event: globalThis.KeyboardEvent | PointerEvent) => {
      if (
        event.type === "keydown" &&
        (event as globalThis.KeyboardEvent).key !== "Escape"
      )
        return;
      if (
        event.type === "pointerdown" &&
        event.target instanceof Node &&
        navRef.current?.contains(event.target)
      )
        return;
      if (
        event.type === "keydown" &&
        navRef.current?.contains(document.activeElement)
      ) {
        const group = document.activeElement?.closest("[data-nav-item]");
        group
          ?.querySelector<HTMLButtonElement>("button[data-nav-trigger]")
          ?.focus();
      }
      if (dropdownTimerRef.current) clearTimeout(dropdownTimerRef.current);
      setActiveDropdown(null);
      setHoveredItem(null);
    };
    window.addEventListener("keydown", dismiss);
    window.addEventListener("pointerdown", dismiss);
    return () => {
      window.removeEventListener("keydown", dismiss);
      window.removeEventListener("pointerdown", dismiss);
      if (dropdownTimerRef.current) clearTimeout(dropdownTimerRef.current);
    };
  }, []);
  return (
    <nav
      className="max-[1280px]:hidden flex h-full min-w-0 items-stretch gap-5 whitespace-nowrap min-[1400px]:gap-8"
      ref={navRef}
      onMouseLeave={handleDropdownLeave}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) closeDropdown();
      }}
      aria-label={t("primary")}
    >
      {nav.map((item, index) => {
        const hasChildren = Boolean(item.children && item.children.length > 0);
        const isRoot = item.to === rootPath;
        const isItemActive =
          (item.to === "/student/courses" &&
            isStudentClassContent(location.pathname)) ||
          isPartOfLearningHub(item.to, location.pathname) ||
          location.pathname === item.to ||
          (!isRoot && location.pathname.startsWith(item.to)) ||
          ((item.to === "/student/timetable" ||
            item.to === "/student/sessions") &&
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
        const isOpen = hasChildren && activeDropdown === item.to;
        const shouldHighlight =
          (hoveredItem ?? activeDropdown) === item.to ||
          (hoveredItem === null && activeDropdown === null && isItemActive);

        if (hasChildren) {
          return (
            <div
              key={item.to}
              data-nav-item="true"
              className="group relative flex h-full items-stretch"
              onMouseEnter={() => handleDropdownEnter(item.to)}
            >
              <button
                type="button"
                data-nav-trigger={item.to}
                aria-expanded={isOpen}
                aria-controls={`desktop-navigation-${index}`}
                onFocus={() => {
                  clearDropdownTimer();
                  setHoveredItem(item.to);
                  setActiveDropdown((open) => (open === item.to ? open : null));
                }}
                onKeyDown={(event) => {
                  if (["ArrowDown", "Enter", " "].includes(event.key)) {
                    event.preventDefault();
                    handleDropdownEnter(item.to);
                    requestAnimationFrame(() =>
                      document
                        .getElementById(`desktop-navigation-${index}`)
                        ?.querySelector<HTMLAnchorElement>("a")
                        ?.focus(),
                    );
                  }
                }}
                onClick={() => {
                  clearDropdownTimer();
                  setActiveDropdown(isOpen ? null : item.to);
                }}
                className={cn(
                  "relative flex h-full items-center gap-1.5 px-1 text-sm font-semibold no-underline transition-colors select-none",
                  shouldHighlight
                    ? "text-brand-700"
                    : "text-slate-700 hover:text-brand-700",
                )}
              >
                <span>{item.label}</span>
                <ChevronDown
                  size={13}
                  className={cn(
                    "shrink-0 transition-transform duration-200",
                    isOpen
                      ? "rotate-180 text-brand-700"
                      : "text-slate-400 group-hover:text-brand-700",
                  )}
                />

                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute bottom-0 inset-x-0 h-0.5 bg-brand-500 rounded-full transition-opacity motion-reduce:transition-none",
                    shouldHighlight ? "opacity-100" : "opacity-0",
                  )}
                />
              </button>

              {/* Clean Human-Crafted Dropdown Popover (Flush drawer, zero rainbow clutter) */}
              <div
                id={`desktop-navigation-${index}`}
                aria-hidden={!isOpen}
                inert={!isOpen}
                className={cn(
                  "absolute left-0 top-full z-50 pt-0 origin-top-left transition-[opacity,transform] duration-150 ease-out motion-reduce:transform-none motion-reduce:transition-none",
                  isOpen
                    ? "opacity-100 scale-100 translate-y-0 pointer-events-auto visible"
                    : "opacity-0 scale-95 -translate-y-1 pointer-events-none invisible",
                )}
                onMouseEnter={() => handleDropdownEnter(item.to)}
              >
                {/* Visible Card Container - clean, restrained, professional */}
                <div className="relative w-[300px] whitespace-normal rounded-xl border border-slate-200/80 bg-white/95 backdrop-blur-md p-1.5 shadow-xl ring-1 ring-slate-900/5">
                  <div className="space-y-0.5">
                    {item.children?.map((child) => {
                      const isChildActive = isChildItemActive(
                        location.pathname,
                        child.to,
                        item.children,
                      );
                      const ChildIcon = child.icon || item.icon;

                      return (
                        <NavLink
                          key={child.to}
                          to={child.to}
                          onClick={closeDropdown}
                          className={cn(
                            "group/item flex items-start gap-2.5 rounded-lg p-2 text-xs no-underline transition-colors",
                            isChildActive
                              ? "bg-slate-50 text-brand-900 font-semibold"
                              : "text-slate-700 hover:bg-slate-50",
                          )}
                        >
                          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-500 transition-colors group-hover/item:bg-brand-50 group-hover/item:text-brand-700">
                            <ChildIcon size={14} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-semibold text-slate-800 group-hover/item:text-brand-700 transition-colors">
                                {child.label}
                              </span>
                              {isChildActive && (
                                <span className="h-1.5 w-1.5 rounded-full bg-brand-600 shrink-0" />
                              )}
                            </div>
                            {child.description && (
                              <div className="mt-0.5 text-[11px] font-normal leading-snug text-slate-500">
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
            </div>
          );
        }

        return (
          <div
            key={item.to}
            data-nav-item="true"
            className="group relative flex h-full items-stretch"
            onMouseEnter={() => handleDropdownEnter(item.to, false)}
          >
            <NavLink
              to={item.to}
              end={isRoot}
              onFocus={() => handleDropdownEnter(item.to, false)}
              className={cn(
                "relative flex h-full items-center gap-1.5 px-1 text-sm font-semibold no-underline transition-colors select-none",
                shouldHighlight
                  ? "text-brand-700"
                  : "text-slate-700 hover:text-brand-700",
              )}
            >
              <span>{item.label}</span>
              <span
                aria-hidden="true"
                className={cn(
                  "absolute bottom-0 inset-x-0 h-0.5 bg-brand-500 rounded-full transition-opacity motion-reduce:transition-none",
                  shouldHighlight ? "opacity-100" : "opacity-0",
                )}
              />
            </NavLink>
          </div>
        );
      })}
    </nav>
  );
}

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
  useAcademicCalendarRefresh(accountRole === "Coordinator");
  const role: PortalKey = accountRole ? roleKeys[accountRole] : "student";
  const { t } = useTranslation("navigation");
  const { t: commonT } = useTranslation("common");
  const nav = useMemo(() => buildNavigation(t)[role], [role, t]);
  const initials = (user?.fullName || user?.email || "User")
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const meta = {
    name: user?.fullName || user?.email || "HELIX user",
    role: commonT(`roles.${accountRole || "User"}`),
    shortRole:
      accountRole === "HopeSchoolRepresentative"
        ? "Hope School"
        : commonT(`roles.${accountRole || "User"}`),
    initials,
  };
  const defaultNavLayout = role === "admin" ? "sidebar" : "header";
  const [navLayout] = useNavLayout(defaultNavLayout);
  const isSidebarMode = navLayout === "sidebar";
  const [sidebarCollapsed, setSidebarCollapsed] =
    useState(readSidebarCollapsed);
  const toggleSidebarCollapsed = () => {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    writeNumericLayoutPreference(SIDEBAR_COLLAPSE_STORAGE_KEY, next ? 1 : 0);
  };
  const [mobileOpen, setMobileOpen] = useState(false);
  const [roleMenu, setRoleMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const roleMenuRef = useRef<HTMLDivElement>(null);
  const rootPath = nav[0]?.to;
  const activeItem = useMemo(
    () =>
      nav.find(
        (item) =>
          (item.to === "/student/courses" &&
            isStudentClassContent(location.pathname)) ||
          isPartOfLearningHub(item.to, location.pathname) ||
          location.pathname === item.to ||
          (item.to !== rootPath && location.pathname.startsWith(item.to)) ||
          ((item.to === "/student/timetable" ||
            item.to === "/student/sessions") &&
            (location.pathname === "/student/timetable" ||
              location.pathname === "/student/sessions")) ||
          Boolean(
            item.children?.some(
              (child) =>
                location.pathname === child.to ||
                location.pathname.startsWith(child.to),
            ),
          ),
      ) || nav[0],
    [location.pathname, nav, rootPath],
  );
  const activePageLabel = useMemo(() => {
    if (location.pathname === "/profile") return t("profileSettings");
    if (location.pathname === "/notifications") return t("notifications");
    if (activeItem?.children?.length) {
      const matchedChild = activeItem.children.find((child) =>
        isChildItemActive(location.pathname, child.to, activeItem.children),
      );
      if (matchedChild) return matchedChild.label;
    }
    return activeItem?.label ?? t("overview");
  }, [activeItem, location.pathname, t]);

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase().trim();
    const results: Array<{
      label: string;
      to: string;
      category: string;
      description?: string;
    }> = [];

    for (const item of nav) {
      if (item.label.toLowerCase().includes(q)) {
        results.push({
          label: item.label,
          to: item.to,
          category: t("navigation"),
        });
      }
      if (item.children) {
        for (const child of item.children) {
          if (
            child.label.toLowerCase().includes(q) ||
            child.description?.toLowerCase().includes(q)
          ) {
            results.push({
              label: child.label,
              to: child.to,
              category: item.label,
              description: child.description,
            });
          }
        }
      }
    }
    return results.slice(0, 6);
  }, [searchQuery, nav, t]);

  const queryClient = useQueryClient();
  useNotificationHub();

  const { data: unreadNotificationsCount = 0 } = useQuery({
    queryKey: notificationKeys.unreadCount(user?.id ?? 0),
    queryFn: () => notificationsApi.getUnreadCount(),
    enabled: Boolean(user),
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  });

  const navigateShared = (path: string) => {
    setRoleMenu(false);
    setMobileOpen(false);
    navigate(path);
  };

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
        setSearchFocused(true);
        return;
      }
      if (event.key === "Escape") {
        if (roleMenu)
          roleMenuRef.current
            ?.querySelector<HTMLButtonElement>("button")
            ?.focus();
        setMobileOpen(false);
        setRoleMenu(false);
        setSearchFocused(false);
        searchInputRef.current?.blur();
      }
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (
        roleMenu &&
        event.target instanceof Node &&
        !roleMenuRef.current?.contains(event.target)
      ) {
        setRoleMenu(false);
      }
      if (
        searchFocused &&
        event.target instanceof Node &&
        !searchContainerRef.current?.contains(event.target)
      ) {
        setSearchFocused(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [roleMenu, role, searchFocused]);

  const [previousPath, setPreviousPath] = useState(location.pathname);
  if (previousPath !== location.pathname) {
    setPreviousPath(location.pathname);
    setSearchFocused(false);
    setSearchQuery("");
    setMobileOpen(false);
  }

  useEffect(() => {
    if (searchFocused) searchInputRef.current?.focus();
  }, [searchFocused]);

  useEffect(() => {
    if (!isSidebarMode || !mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isSidebarMode, mobileOpen]);

  const goHome = () => navigate(getDefaultRouteForRole(accountRole));

  return (
    <div
      className={cn(
        "app-canvas flex",
        isSidebarMode
          ? containedContent
            ? "h-dvh overflow-hidden"
            : "min-h-screen"
          : cn(
              "flex-col",
              containedContent ? "h-dvh overflow-hidden" : "min-h-screen",
            ),
      )}
    >
      {isSidebarMode && (
        <>
          {/* Desktop collapsible sidebar */}
          <aside
            className={cn(
              "sidebar-shell sticky top-0 z-[61] hidden h-dvh shrink-0 self-start flex-col border-r border-line bg-white text-ink transition-[width] duration-200 motion-reduce:transition-none lg:flex",
              sidebarCollapsed ? "w-[68px]" : "w-[248px]",
            )}
          >
            <div
              className={cn(
                "flex h-[52px] shrink-0 items-center gap-2 border-b border-line px-3",
                sidebarCollapsed && "justify-center px-0",
              )}
            >
              <button
                type="button"
                className={cn(
                  "flex items-center border-0 bg-transparent p-0 transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
                  sidebarCollapsed && "[&_strong]:hidden",
                )}
                onClick={goHome}
                aria-label={t("goOverview")}
                title={sidebarCollapsed ? t("goOverview") : undefined}
              >
                <BrandLogo compact />
              </button>
              {!sidebarCollapsed && (
                <span
                  className="ml-auto inline-flex items-center rounded-md border border-slate-200/60 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                  aria-label={t("workspace", { role: meta.role })}
                >
                  {meta.shortRole}
                </span>
              )}
            </div>
            <nav
              aria-label={t("primary")}
              className="min-h-0 flex-1 overflow-y-auto px-2 py-3"
            >
              <AppSidebarNav
                nav={nav}
                pathname={location.pathname}
                collapsed={sidebarCollapsed}
              />
            </nav>
            <div className="shrink-0 border-t border-line p-2">
              <button
                type="button"
                onClick={toggleSidebarCollapsed}
                aria-label={
                  sidebarCollapsed ? t("expandSidebar") : t("collapseSidebar")
                }
                title={
                  sidebarCollapsed ? t("expandSidebar") : t("collapseSidebar")
                }
                className={cn(
                  "flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium text-ink-muted transition-colors hover:bg-slate-50 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 motion-reduce:transition-none",
                  sidebarCollapsed && "justify-center px-0",
                )}
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen size={17} aria-hidden="true" />
                ) : (
                  <PanelLeftClose size={17} aria-hidden="true" />
                )}
                {!sidebarCollapsed && <span>{t("collapseSidebar")}</span>}
              </button>
            </div>
          </aside>

          {/* Mobile slide-out sidebar drawer */}
          <div
            className={cn(
              "fixed inset-0 z-[70] lg:hidden",
              mobileOpen ? "visible" : "invisible pointer-events-none",
            )}
            aria-hidden={!mobileOpen}
            inert={!mobileOpen}
          >
            <div
              className={cn(
                "absolute inset-0 bg-slate-900/40 transition-opacity duration-200 motion-reduce:transition-none",
                mobileOpen ? "opacity-100" : "opacity-0",
              )}
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <aside
              id="mobile-navigation"
              role="dialog"
              aria-modal="true"
              aria-label={t("mobile")}
              className={cn(
                "sidebar-shell absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col border-r border-line bg-white shadow-xl transition-transform duration-200 motion-reduce:transition-none",
                mobileOpen ? "translate-x-0" : "-translate-x-full",
              )}
            >
              <div className="flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-line px-3">
                <button
                  type="button"
                  className="flex items-center border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  onClick={() => {
                    setMobileOpen(false);
                    goHome();
                  }}
                  aria-label={t("goOverview")}
                >
                  <BrandLogo compact />
                </button>
                <button
                  type="button"
                  className="grid h-8 w-8 place-items-center rounded-lg border border-line/70 bg-surface-2 text-ink hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  onClick={() => setMobileOpen(false)}
                  aria-label={t("close")}
                >
                  <X size={18} />
                </button>
              </div>
              <nav
                aria-label={t("mobile")}
                className="min-h-0 flex-1 overflow-y-auto px-2 py-3"
              >
                <AppSidebarNav
                  nav={nav}
                  pathname={location.pathname}
                  collapsed={false}
                  onNavigate={() => setMobileOpen(false)}
                />
                <div className="mt-3 space-y-0.5 border-t border-line pt-3">
                  <Link
                    to="/notifications"
                    onClick={() => setMobileOpen(false)}
                    className="flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-ink-muted no-underline hover:bg-slate-50 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  >
                    <Bell size={17} aria-hidden="true" />
                    <span className="flex-1">{t("notifications")}</span>
                    {unreadNotificationsCount > 0 && (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
                        {t("unread", { count: unreadNotificationsCount })}
                      </span>
                    )}
                  </Link>
                  <Link
                    to="/profile"
                    onClick={() => setMobileOpen(false)}
                    className="flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-ink-muted no-underline hover:bg-slate-50 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  >
                    <UserRound size={17} aria-hidden="true" />
                    <span className="flex-1">{t("profile")}</span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </nav>
            </aside>
          </div>
        </>
      )}

      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          containedContent && "min-h-0",
        )}
      >
        <header className="sticky top-0 z-[60] shrink-0 border-b border-slate-200/60 glass">
          <div className="flex h-[52px] w-full items-center justify-between gap-1.5 px-2 sm:gap-3 sm:px-6 lg:px-8">
            {/* Left: Mobile trigger, Brand Logo & Role Pill (or Active Page Title in Sidebar mode) */}
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-3 shrink-0">
              <button
                className={cn(
                  "h-8 w-8 place-items-center rounded-lg border border-line/70 bg-surface-2 text-ink hover:bg-surface transition-colors",
                  isSidebarMode ? "grid lg:hidden" : "hidden max-[1280px]:grid",
                )}
                onClick={() => setMobileOpen((v) => !v)}
                aria-label={mobileOpen ? t("close") : t("open")}
                aria-expanded={mobileOpen}
                aria-controls="mobile-navigation"
              >
                {mobileOpen ? <X size={18} /> : <Menu size={18} />}
              </button>

              <button
                className={cn(
                  "flex items-center border-0 bg-transparent p-0 transition-opacity hover:opacity-85 max-[380px]:[&_strong]:hidden",
                  isSidebarMode && "lg:hidden",
                )}
                type="button"
                onClick={goHome}
                aria-label={t("goOverview")}
              >
                <BrandLogo compact />
              </button>

              {isSidebarMode ? (
                <span className="hidden min-w-0 truncate text-sm font-semibold text-ink lg:block">
                  {activePageLabel}
                </span>
              ) : (
                <div
                  className="hidden md:flex items-center pl-2.5 border-l border-line/70"
                  aria-label={t("workspace", { role: meta.role })}
                >
                  <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 border border-slate-200/60">
                    {meta.shortRole}
                  </span>
                </div>
              )}
            </div>

            {/* Center: Top bar navigation when in Header mode */}
            {!isSidebarMode && (
              <DesktopNavigation
                key={`${role}:${location.pathname}`}
                nav={nav}
              />
            )}

            {/* Right: Direct In-Place Search, Notifications, Profile */}
            <div className="flex items-center gap-0 sm:gap-2.5 shrink-0">
              {/* Direct In-Place Quick Search */}
              {role !== "coordinator" && (
                <div
                  className="relative max-sm:w-8 max-sm:h-8"
                  ref={searchContainerRef}
                >
                  <button
                    type="button"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-ink-muted sm:hidden"
                    aria-label={t("quickSearch")}
                    onClick={() => setSearchFocused(true)}
                  >
                    <Search size={16} />
                  </button>
                  <div
                    className={cn(
                      "group items-center h-8 rounded-lg border bg-slate-50/90 transition-all duration-200 sm:flex",
                      searchFocused
                        ? "flex max-sm:fixed max-sm:left-4 max-sm:right-4 max-sm:top-16 max-sm:z-50 max-sm:w-auto"
                        : "hidden",
                      searchFocused
                        ? "w-56 sm:w-64 lg:w-72 bg-white border-brand-500 ring-2 ring-brand-500/10 shadow-xs"
                        : "w-32 sm:w-36 md:w-44 lg:w-48 border-slate-200/90 hover:border-slate-300 hover:bg-white",
                    )}
                  >
                    <Search
                      size={13}
                      className={cn(
                        "ml-2.5 shrink-0 transition-colors",
                        searchFocused
                          ? "text-brand-600"
                          : "text-slate-400 group-hover:text-slate-600",
                      )}
                    />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onFocus={() => setSearchFocused(true)}
                      placeholder={t("quickSearchPlaceholder")}
                      className="w-full h-full bg-transparent border-0 px-2 text-xs text-slate-800 placeholder:text-ink-muted focus:outline-none focus:ring-0"
                      aria-label={t("directSearch")}
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          searchInputRef.current?.focus();
                        }}
                        className="mr-2 p-0.5 rounded text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>

                  {/* Direct Search Results Popover (Only shows when user types a query) */}
                  {searchFocused && searchQuery.trim().length > 0 && (
                    <div className="absolute right-0 top-full mt-1.5 w-72 sm:w-80 rounded-xl border border-slate-200/90 bg-white p-1.5 shadow-2xl ring-1 ring-slate-900/5 z-50 max-sm:fixed max-sm:left-4 max-sm:right-4 max-sm:top-24 max-sm:w-auto">
                      {searchResults.length > 0 ? (
                        <div className="space-y-0.5">
                          <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            {t("resultsCount", { count: searchResults.length })}
                          </div>
                          {searchResults.map((result) => (
                            <button
                              key={result.to}
                              type="button"
                              onMouseDown={() => {
                                navigate(result.to);
                                setSearchFocused(false);
                                setSearchQuery("");
                              }}
                              className="w-full flex items-start gap-2.5 rounded-lg p-2 text-left text-xs hover:bg-slate-50 transition-colors cursor-pointer"
                            >
                              <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                                <Search size={12} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="font-semibold text-slate-800 flex items-center justify-between">
                                  <span>{result.label}</span>
                                  <span className="text-[10px] font-medium text-slate-400">
                                    {result.category}
                                  </span>
                                </div>
                                {result.description && (
                                  <div className="text-[10px] text-slate-400 truncate">
                                    {result.description}
                                  </div>
                                )}
                              </div>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="py-6 text-center text-xs text-slate-400">
                          {t("noResults", { query: searchQuery })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Appearance & Layout Selector + Fullscreen + Language */}
              <AppearanceSelector defaultNavLayout={defaultNavLayout} />
              <FullscreenToggle />
              <LanguageSelector />

              {/* Notifications */}
              <NotificationErrorBoundary
                compact
                onReset={() => {
                  void queryClient.resetQueries({
                    queryKey: ["notifications"],
                  });
                }}
              >
                <NotificationPopover unreadCount={unreadNotificationsCount} />
              </NotificationErrorBoundary>

              {/* Professional Account Profile Pill & Menu */}
              <div className="relative" ref={roleMenuRef}>
                <button
                  className={cn(
                    "relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700 ring-1 ring-line transition-colors hover:bg-brand-100",
                    roleMenu && "ring-2 ring-brand-500",
                  )}
                  type="button"
                  onClick={() => setRoleMenu((v) => !v)}
                  aria-expanded={roleMenu}
                  aria-haspopup="menu"
                  aria-controls="role-menu"
                  aria-label={t("accountMenu", { name: meta.name })}
                  title={meta.name}
                >
                  {/* Modern Gradient Avatar with Status Indicator */}
                  <span
                    aria-hidden="true"
                    className="grid h-full w-full place-items-center overflow-hidden rounded-full"
                  >
                    {meta.initials}
                    {user?.avatarUrl ? (
                      <img
                        key={user.avatarUrl}
                        src={user.avatarUrl}
                        alt=""
                        className="absolute inset-0 h-full w-full rounded-full object-cover"
                        onError={(event) => {
                          event.currentTarget.style.display = "none";
                        }}
                      />
                    ) : null}
                  </span>
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 right-0 grid h-3.5 w-3.5 place-items-center rounded-full border border-line bg-white"
                  >
                    <ChevronDown
                      size={10}
                      className={cn(
                        "text-slate-400 transition-transform duration-200",
                        roleMenu && "rotate-180 text-brand-700",
                      )}
                    />
                  </span>
                </button>

                <div
                  className={cn(
                    "absolute right-0 top-full z-50 mt-3 w-[280px] max-w-[calc(100vw-32px)] rounded-2xl border border-line bg-white p-2 text-ink shadow-lg transition-[opacity,visibility] duration-150 motion-reduce:transition-none",
                    roleMenu
                      ? "visible opacity-100"
                      : "invisible pointer-events-none opacity-0",
                  )}
                  id="role-menu"
                  role="menu"
                  aria-hidden={!roleMenu}
                  inert={!roleMenu}
                >
                  {/* User Profile Header Card */}
                  <div className="mb-2 border-b border-line px-3 pb-4 pt-3">
                    <div className="min-w-0">
                      <div className="break-words text-sm font-semibold text-ink">
                        {meta.name}
                      </div>
                      <div
                        className="mt-1 truncate text-xs text-ink-muted"
                        title={user?.email}
                      >
                        {user?.email || "user@helix.edu"}
                      </div>
                      <div className="mt-2">
                        <span className="text-xs font-medium text-brand-700">
                          {meta.role}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Menu Action Items */}
                  <div className="space-y-0.5">
                    <button
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-brand-700 transition-colors cursor-pointer"
                      onClick={() => navigateShared("/profile")}
                    >
                      <UserRound size={15} className="text-slate-400" />
                      <span className="flex-1 text-left">
                        {t("profileSettings")}
                      </span>
                    </button>

                    {accountRole === "Student" && (
                      <button
                        className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-brand-700 transition-colors cursor-pointer"
                        onClick={() => navigateShared("/student/proficiency")}
                      >
                        <BookOpen size={15} className="text-slate-400" />
                        <span className="flex-1 text-left">
                          {t("learningProfile")}
                        </span>
                      </button>
                    )}

                    <button
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-brand-700 transition-colors cursor-pointer"
                      onClick={() => navigateShared("/notifications")}
                    >
                      <Bell size={15} className="text-slate-400" />
                      <span className="flex-1 text-left">
                        {t("notifications")}
                      </span>
                      {unreadNotificationsCount > 0 && (
                        <span className="rounded-full bg-rose-50 px-1.5 py-0.2 text-[10px] font-bold text-rose-600 border border-rose-200/60">
                          {unreadNotificationsCount}
                        </span>
                      )}
                    </button>

                    <div className="my-1 border-t border-slate-100" />

                    <button
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      onClick={async () => {
                        try {
                          await logout();
                        } finally {
                          navigate("/login", { replace: true });
                        }
                      }}
                    >
                      <LogOut size={15} className="text-rose-500" />
                      <span className="flex-1 text-left">{t("signOut")}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {!isSidebarMode && (
            <div
              className={cn(
                "absolute inset-x-0 top-[52px] hidden max-h-0 overflow-hidden border-b border-line bg-white opacity-0 shadow-md transition-[max-height,opacity] duration-200 max-[1280px]:block",
                mobileOpen &&
                  "max-h-[calc(100vh-52px)] overflow-y-auto opacity-100",
              )}
              id="mobile-navigation"
              hidden={!mobileOpen}
              aria-hidden={!mobileOpen}
              inert={!mobileOpen}
            >
              <div className="grid gap-1 bg-brand-700 px-[22px] py-[17px] text-white">
                <span className="text-[10px] uppercase tracking-[0.1em] text-white">
                  {meta.role}
                </span>
                <strong>{activeItem.label}</strong>
              </div>
              <nav
                className="grid px-4 pb-[18px] pt-2"
                aria-label={t("mobile")}
              >
                {nav.map(({ to, label, icon: Icon, children }) => {
                  const hasChildren = Boolean(children && children.length > 0);
                  const isRoot = to === rootPath;
                  const isItemActive =
                    (to === "/student/courses" &&
                      isStudentClassContent(location.pathname)) ||
                    isPartOfLearningHub(to, location.pathname) ||
                    location.pathname === to ||
                    (!isRoot && location.pathname.startsWith(to)) ||
                    ((to === "/student/timetable" ||
                      to === "/student/sessions") &&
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
                              onClick={() => setMobileOpen(false)}
                              className={cn(
                                "flex items-center gap-2.5 py-2 pl-9 pr-3 text-xs font-semibold text-ink-muted no-underline hover:text-brand-800",
                                isChildItemActive(
                                  location.pathname,
                                  child.to,
                                  children,
                                ) && "bg-brand-100/50 font-bold text-brand-900",
                              )}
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
                  <span>{t("notifications")}</span>
                  {unreadNotificationsCount > 0 && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
                      {t("unread", { count: unreadNotificationsCount })}
                    </span>
                  )}
                </NavLink>
                {accountRole === "Student" && (
                  <NavLink
                    className="grid min-h-[51px] grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-line px-[7px] text-sm font-bold text-ink-muted no-underline"
                    to="/student/proficiency"
                    onClick={() => setMobileOpen(false)}
                  >
                    <BookOpen size={19} />
                    <span>{t("learningProfile")}</span>
                    <ChevronRight size={17} />
                  </NavLink>
                )}
                <NavLink
                  className="grid min-h-[51px] grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-line px-[7px] text-sm font-bold text-ink-muted no-underline"
                  to="/profile"
                  onClick={() => setMobileOpen(false)}
                >
                  <UserRound size={19} />
                  <span>{t("profile")}</span>
                  <ChevronRight size={17} />
                </NavLink>
              </nav>
            </div>
          )}
        </header>

        <div
          className={
            containedContent ? "min-h-0 flex-1 flex flex-col" : "flex-1"
          }
        >
          <main
            className={
              containedContent
                ? "h-full min-h-0 w-full flex-1 flex flex-col"
                : "w-full px-[clamp(22px,3.2vw,52px)] pb-[78px] pt-[38px] max-[1080px]:pt-7 max-md:px-4 max-md:pb-8"
            }
          >
            {children}
          </main>
        </div>

        {role === "student" ? (
          <nav
            className="sticky bottom-0 z-40 hidden min-h-[65px] w-full shrink-0 grid-cols-4 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] max-md:grid"
            aria-label={t("studentNavigation")}
          >
            {nav.slice(0, 4).map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/student"}
                className={({ isActive }) =>
                  cn(
                    "relative grid place-content-center justify-items-center gap-1 text-[9px] font-bold text-ink-subtle no-underline",
                    (isActive || isPartOfLearningHub(to, location.pathname)) &&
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
      </div>

      {role === "coordinator" ? (
        <ClassAssistantDock
          hideLauncher
          links={{
            program: (id) => `/coordinator/programs/${id}`,
            course: (id) => `/coordinator/courses/${id}`,
            class: (id) => `/coordinator/classes/${id}`,
          }}
          onCreated={() => void invalidateAcademicOperations(queryClient)}
        />
      ) : role === "admin" ? (
        <ClassAssistantDock
          hideLauncher
          links={{
            program: (id) => `/admin/academic/programs/${id}`,
            course: (id) => `/admin/academic/courses/${id}`,
            class: (id) => `/admin/academic/classes/${id}`,
          }}
          onCreated={() => void invalidateAcademicOperations(queryClient)}
        />
      ) : null}

      <GlobalPhinDock />
    </div>
  );
}
