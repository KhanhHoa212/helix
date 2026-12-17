import type { TFunction } from "i18next";
import { useTranslation } from "@/shared/i18n";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  Bell,
  BookOpen,
  Bot,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  FileCheck2,
  FileSpreadsheet,
  LayoutDashboard,
  Layers3,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  School,
  ScrollText,
  Search,
  UserRound,
  Users,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import BrandLogo from "@/components/common/BrandLogo";
import AppearanceSelector from "@/components/common/AppearanceSelector";
import FullscreenToggle from "@/components/common/FullscreenToggle";
import LanguageSelector from "@/components/common/LanguageSelector";
import { notificationsApi } from "@/features/notifications/api/notificationsApi";
import { notificationKeys } from "@/features/notifications/api/notificationKeys";
import { useNotificationHub } from "@/features/notifications/hooks/useNotificationHub";
import { NotificationPopover } from "@/features/notifications/components/NotificationPopover";
import { NotificationErrorBoundary } from "@/features/notifications/components/NotificationErrorBoundary";
import { useAuth } from "@/features/auth/AuthContext";
import ClassAssistantDock from "@/features/class-assistant/components/ClassAssistantDock";
import GlobalPhinDock from "@/features/phin-dock/GlobalPhinDock";
import { invalidateAcademicOperations } from "@/features/coordinator/queryKeys";
import {
  readNumericLayoutPreference,
  writeNumericLayoutPreference,
} from "@/shared/ui/layoutPreferences";
import { cn } from "@/shared/utils/cn";

const COLLAPSE_STORAGE_KEY = "helix.admin.sidebarCollapsed";

interface AdminNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  description?: string;
}

interface AdminNavGroup {
  key: string;
  label: string;
  items: AdminNavItem[];
}

function buildAdminNavigation(t: TFunction<"navigation">): {
  overview: AdminNavItem;
  groups: AdminNavGroup[];
} {
  return {
    overview: { to: "/admin", label: t("overview"), icon: LayoutDashboard },
    groups: [
      {
        key: "usersAccess",
        label: t("usersAccess"),
        items: [
          {
            to: "/admin/users",
            label: t("usersList"),
            icon: Users,
            description: t("usersDescription"),
          },
          {
            to: "/admin/users/import",
            label: t("importStudents"),
            icon: FileSpreadsheet,
            description: t("bulkImportDescription"),
          },
        ],
      },
      {
        key: "academic",
        label: t("academic"),
        items: [
          {
            to: "/admin/academic/programs",
            label: t("programs"),
            icon: Layers3,
            description: t("adminProgramsDescription"),
          },
          {
            to: "/admin/academic/courses",
            label: t("courses"),
            icon: BookOpen,
            description: t("adminCoursesDescription"),
          },
          {
            to: "/admin/academic/classes",
            label: t("classes"),
            icon: School,
            description: t("adminClassesDescription"),
          },
        ],
      },
      {
        key: "systemAudit",
        label: t("systemAudit"),
        items: [
          {
            to: "/admin/monitoring",
            label: t("systemMonitoring"),
            icon: Activity,
            description: t("monitoringDescription"),
          },
          {
            to: "/admin/audit",
            label: t("auditTrail"),
            icon: ScrollText,
            description: t("auditDescription"),
          },
          {
            to: "/admin/maintenance",
            label: t("systemMaintenance"),
            icon: Wrench,
            description: t("maintenanceNavDescription"),
          },
          {
            to: "/admin/ai-reports",
            label: t("aiReports"),
            icon: Bot,
            description: t("aiReportsDescription"),
          },
          {
            to: "/admin/import-reviews",
            label: t("importReviews"),
            icon: FileCheck2,
            description: t("importReviewsDescription"),
          },
          {
            to: "/admin/timetable",
            label: t("systemSchedule"),
            icon: CalendarDays,
            description: t("scheduleDescription"),
          },
        ],
      },
    ],
  };
}

function isItemActive(
  pathname: string,
  itemTo: string,
  siblings: Array<{ to: string }>,
): boolean {
  if (pathname === itemTo) return true;
  if (!pathname.startsWith(`${itemTo}/`)) return false;
  const hasMoreSpecificSibling = siblings.some(
    (sibling) =>
      sibling.to !== itemTo &&
      sibling.to.length > itemTo.length &&
      (pathname === sibling.to || pathname.startsWith(`${sibling.to}/`)),
  );
  return !hasMoreSpecificSibling;
}

function readCollapsed(): boolean {
  return readNumericLayoutPreference(COLLAPSE_STORAGE_KEY, 0, 0, 1) === 1;
}

function SidebarNav({
  overview,
  groups,
  pathname,
  collapsed,
  onNavigate,
}: {
  overview: AdminNavItem;
  groups: AdminNavGroup[];
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const allItems = useMemo(
    () => [overview, ...groups.flatMap((group) => group.items)],
    [overview, groups],
  );

  const renderLink = (item: AdminNavItem, active: boolean) => {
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

  return (
    <div className="space-y-1">
      {renderLink(overview, pathname === overview.to)}
      {groups.map((group) => (
        <section key={group.key} className="pt-3">
          {collapsed ? (
            <div
              aria-hidden="true"
              className="mx-3 mb-2 border-t border-line/80"
            />
          ) : (
            <h2 className="mb-1 px-2.5 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
              {group.label}
            </h2>
          )}
          <div className="space-y-0.5">
            {group.items.map((item) =>
              renderLink(item, isItemActive(pathname, item.to, allItems)),
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

export default function AdminLayout({
  children,
  containedContent = false,
}: {
  children: ReactNode;
  containedContent?: boolean;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, role: accountRole, logout, getDefaultRouteForRole } = useAuth();
  const { t } = useTranslation("navigation");
  const { t: commonT } = useTranslation("common");
  const { overview, groups } = useMemo(() => buildAdminNavigation(t), [t]);
  const allItems = useMemo(
    () => [overview, ...groups.flatMap((group) => group.items)],
    [overview, groups],
  );
  const initials = (user?.fullName || user?.email || "User")
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const meta = {
    name: user?.fullName || user?.email || "HELIX user",
    role: commonT(`roles.${accountRole || "User"}`),
    initials,
  };

  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [roleMenu, setRoleMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const roleMenuRef = useRef<HTMLDivElement>(null);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    writeNumericLayoutPreference(COLLAPSE_STORAGE_KEY, next ? 1 : 0);
  };

  const activeItem = useMemo(
    () =>
      allItems.find((item) =>
        isItemActive(location.pathname, item.to, allItems),
      ) ?? overview,
    [allItems, location.pathname, overview],
  );

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase().trim();
    const results: Array<{
      label: string;
      to: string;
      category: string;
      description?: string;
    }> = [];
    if (overview.label.toLowerCase().includes(q)) {
      results.push({
        label: overview.label,
        to: overview.to,
        category: t("navigation"),
      });
    }
    for (const group of groups) {
      for (const item of group.items) {
        if (
          item.label.toLowerCase().includes(q) ||
          item.description?.toLowerCase().includes(q)
        ) {
          results.push({
            label: item.label,
            to: item.to,
            category: group.label,
            description: item.description,
          });
        }
      }
    }
    return results.slice(0, 6);
  }, [searchQuery, overview, groups, t]);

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
  }, [roleMenu, searchFocused]);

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
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileOpen]);

  const goHome = () => navigate(getDefaultRouteForRole(accountRole));

  return (
    <div
      className={cn(
        "app-canvas flex",
        containedContent ? "h-dvh overflow-hidden" : "min-h-screen",
      )}
    >
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "sidebar-shell sticky top-0 z-[61] hidden h-dvh shrink-0 self-start flex-col border-r border-line bg-white text-ink transition-[width] duration-200 motion-reduce:transition-none lg:flex",
          collapsed ? "w-[68px]" : "w-[248px]",
        )}
      >
        <div
          className={cn(
            "flex h-[52px] shrink-0 items-center gap-2 border-b border-line px-3",
            collapsed && "justify-center px-0",
          )}
        >
          <button
            type="button"
            className={cn(
              "flex items-center border-0 bg-transparent p-0 transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
              collapsed && "[&_strong]:hidden",
            )}
            onClick={goHome}
            aria-label={t("goOverview")}
            title={collapsed ? t("goOverview") : undefined}
          >
            <BrandLogo compact />
          </button>
          {!collapsed && (
            <span
              className="ml-auto inline-flex items-center rounded-md border border-slate-200/60 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
              aria-label={t("workspace", { role: meta.role })}
            >
              {meta.role}
            </span>
          )}
        </div>
        <nav
          aria-label={t("adminSidebar")}
          className="min-h-0 flex-1 overflow-y-auto px-2 py-3"
        >
          <SidebarNav
            overview={overview}
            groups={groups}
            pathname={location.pathname}
            collapsed={collapsed}
          />
        </nav>
        <div className="shrink-0 border-t border-line p-2">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? t("expandSidebar") : t("collapseSidebar")}
            title={collapsed ? t("expandSidebar") : t("collapseSidebar")}
            className={cn(
              "flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium text-ink-muted transition-colors hover:bg-slate-50 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 motion-reduce:transition-none",
              collapsed && "justify-center px-0",
            )}
          >
            {collapsed ? (
              <PanelLeftOpen size={17} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={17} aria-hidden="true" />
            )}
            {!collapsed && <span>{t("collapseSidebar")}</span>}
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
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
          id="admin-mobile-sidebar"
          role="dialog"
          aria-modal="true"
          aria-label={t("adminSidebar")}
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
            aria-label={t("adminSidebar")}
            className="min-h-0 flex-1 overflow-y-auto px-2 py-3"
          >
            <SidebarNav
              overview={overview}
              groups={groups}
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

      {/* Content column */}
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          containedContent && "min-h-0",
        )}
      >
        <header className="glass sticky top-0 z-[60] shrink-0 border-b border-slate-200/60">
          <div className="flex h-[52px] w-full items-center justify-between gap-1.5 px-2 sm:gap-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
              <button
                type="button"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line/70 bg-surface-2 text-ink transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 lg:hidden"
                onClick={() => setMobileOpen(true)}
                aria-label={t("open")}
                aria-expanded={mobileOpen}
                aria-controls="admin-mobile-sidebar"
              >
                <Menu size={18} />
              </button>
              <button
                type="button"
                className="flex items-center border-0 bg-transparent p-0 transition-opacity hover:opacity-85 max-[380px]:[&_strong]:hidden lg:hidden"
                onClick={goHome}
                aria-label={t("goOverview")}
              >
                <BrandLogo compact />
              </button>
              <span className="hidden min-w-0 truncate text-sm font-semibold text-ink lg:block">
                {location.pathname === "/profile"
                  ? t("profileSettings")
                  : location.pathname === "/notifications"
                    ? t("notifications")
                    : activeItem.label}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-0 sm:gap-2.5">
              <div
                className="relative max-sm:h-8 max-sm:w-8"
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
                    "group h-8 items-center rounded-lg border bg-slate-50/90 transition-all duration-200 sm:flex",
                    searchFocused
                      ? "flex max-sm:fixed max-sm:left-4 max-sm:right-4 max-sm:top-16 max-sm:z-50 max-sm:w-auto"
                      : "hidden",
                    searchFocused
                      ? "w-56 border-brand-500 bg-white shadow-xs ring-2 ring-brand-500/10 sm:w-64 lg:w-72"
                      : "w-32 border-slate-200/90 hover:border-slate-300 hover:bg-white sm:w-36 md:w-44 lg:w-48",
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
                    className="h-full w-full border-0 bg-transparent px-2 text-xs text-slate-800 placeholder:text-ink-muted focus:outline-none focus:ring-0"
                    aria-label={t("directSearch")}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        searchInputRef.current?.focus();
                      }}
                      className="mr-2 cursor-pointer rounded p-0.5 text-slate-400 transition-colors hover:text-slate-600"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                {searchFocused && searchQuery.trim().length > 0 && (
                  <div className="absolute right-0 top-full z-50 mt-1.5 w-72 rounded-xl border border-slate-200/90 bg-white p-1.5 shadow-2xl ring-1 ring-slate-900/5 max-sm:fixed max-sm:left-4 max-sm:right-4 max-sm:top-24 max-sm:w-auto sm:w-80">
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
                            className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg p-2 text-left text-xs transition-colors hover:bg-slate-50"
                          >
                            <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                              <Search size={12} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between font-semibold text-slate-800">
                                <span>{result.label}</span>
                                <span className="text-[10px] font-medium text-slate-400">
                                  {result.category}
                                </span>
                              </div>
                              {result.description && (
                                <div className="truncate text-[10px] text-slate-400">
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

              <AppearanceSelector defaultNavLayout="sidebar" />
              <FullscreenToggle />
              <LanguageSelector />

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

                  <div className="space-y-0.5">
                    <button
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-brand-700"
                      onClick={() => navigateShared("/profile")}
                    >
                      <UserRound size={15} className="text-slate-400" />
                      <span className="flex-1 text-left">
                        {t("profileSettings")}
                      </span>
                    </button>

                    <button
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-brand-700"
                      onClick={() => navigateShared("/notifications")}
                    >
                      <Bell size={15} className="text-slate-400" />
                      <span className="flex-1 text-left">
                        {t("notifications")}
                      </span>
                      {unreadNotificationsCount > 0 && (
                        <span className="py-0.5 rounded-full border border-rose-200/60 bg-rose-50 px-1.5 text-[10px] font-bold text-rose-600">
                          {unreadNotificationsCount}
                        </span>
                      )}
                    </button>

                    <div className="my-1 border-t border-slate-100" />

                    <button
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50"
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
        </header>

        <div
          className={
            containedContent ? "flex min-h-0 flex-1 flex-col" : "min-w-0 flex-1"
          }
        >
          <main
            className={
              containedContent
                ? "flex h-full min-h-0 w-full flex-1 flex-col"
                : "w-full px-[clamp(22px,3.2vw,52px)] pb-[78px] pt-[38px] max-[1080px]:pt-7 max-md:px-4 max-md:pb-[90px]"
            }
          >
            {children}
          </main>
        </div>
      </div>
      {accountRole === "Admin" ? (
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
