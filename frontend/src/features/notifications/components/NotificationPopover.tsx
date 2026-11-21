import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { useState, useRef, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  BellOff,
  CheckCheck,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { notificationsApi } from "../api/notificationsApi";
import { notificationKeys } from "../api/notificationKeys";
import type { NotificationItem } from "../types";
import {
  getNotificationIcon,
  getNotificationBadgeStyle,
  getNotificationTypeLabel,
} from "../utils/notificationHelpers";
import { fromNow, formatDateTime } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { useNotificationActions } from "../hooks/useNotificationActions";
import { NotificationDetailModal } from "./NotificationDetailModal";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

interface NotificationPopoverProps {
  unreadCount?: number;
}

export function NotificationPopover({
  unreadCount = 0,
}: NotificationPopoverProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<"unread" | "all">("unread");
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const {
    selectedNotification,
    isDetailOpen,
    isMarkingAll,
    closeDetail,
    markAsRead,
    markAllAsRead,
    handleNotificationClick,
  } = useNotificationActions();

  // Close popover on route change (render-phase adjustment avoids cascading effect render)
  const [prevPathname, setPrevPathname] = useState(location.pathname);
  if (prevPathname !== location.pathname) {
    setPrevPathname(location.pathname);
    setIsOpen(false);
  }

  // Sync default filter tab when popover opens (render-phase adjustment)
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (prevIsOpen !== isOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setFilter(unreadCount > 0 ? "unread" : "all");
    }
  }

  // Click outside and Escape key handling
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  // Focus panel on open for smooth keyboard navigation
  useEffect(() => {
    if (isOpen) {
      panelRef.current?.focus();
    }
  }, [isOpen]);

  // Fetch short list (top 6 notifications) based on active filter tab
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: notificationKeys.popover(user?.id ?? 0, filter),
    queryFn: () =>
      notificationsApi.getNotifications({
        isRead: filter === "unread" ? false : undefined,
        pageNumber: 1,
        pageSize: 6,
      }),
    enabled: isOpen && Boolean(user),
    staleTime: 30_000,
  });

  const notifications = data?.items || [];

  const handleMarkAll = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await markAllAsRead();
  };

  const handleItemClick = (item: NotificationItem) => {
    void handleNotificationClick(item, () => {
      setIsOpen(false);
    });
  };

  return (
    <div className="relative" ref={containerRef}>
      {/* Trigger Bell Button */}
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={cn(
          "relative inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors cursor-pointer",
          isOpen
            ? "bg-brand-100 text-brand-900 ring-2 ring-brand-500/20"
            : "hover:bg-brand-100 hover:text-slate-900",
        )}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-controls="notification-popover-panel"
        aria-label={
          unreadCount > 0
            ? t("navigation:notificationsCount", { count: unreadCount })
            : t("notifications:title")
        }
      >
        <Bell size={16} />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white ring-2 ring-white shadow-xs">
            {unreadCount > 99 ? "99+" : formatNumber(unreadCount)}
          </span>
        )}
      </button>

      {/* Popover Panel */}
      {isOpen && (
        <div
          ref={panelRef}
          tabIndex={-1}
          id="notification-popover-panel"
          role="dialog"
          aria-label={t("notifications:title")}
          className="outline-none absolute right-0 top-full mt-2 w-80 sm:w-[380px] max-w-[calc(100vw-24px)] rounded-2xl border border-line bg-white shadow-xl ring-1 ring-black/5 z-50 overflow-hidden flex flex-col max-h-[500px] animate-in fade-in zoom-in-95 duration-150"
        >
          {/* Header */}
          <div className="border-b border-line bg-white/95 backdrop-blur-sm sticky top-0 z-10 px-4 pt-3 pb-2.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-ink">
                  {t("notifications:title")}
                </span>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700 border border-brand-200/60">
                    {t("notifications:unreadCount", { count: unreadCount })}
                  </span>
                )}
              </div>

              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAll}
                  disabled={isMarkingAll}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50 hover:text-brand-900 transition-colors disabled:opacity-50 cursor-pointer"
                  title={t("notifications:markAll")}
                >
                  {isMarkingAll ? (
                    <DolphinSpinner size={13} />
                  ) : (
                    <CheckCheck size={13} />
                  )}
                  <span>{t("notifications:markAll")}</span>
                </button>
              )}
            </div>

            {/* Filter Tabs: Unread vs All */}
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setFilter("unread")}
                className={cn(
                  "flex-1 flex items-center justify-center gap-1.5 rounded-md py-1 text-xs font-semibold transition-colors cursor-pointer",
                  filter === "unread"
                    ? "bg-white text-brand-900 shadow-2xs font-bold"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                <span>{t("notifications:unreadTab")}</span>
                {unreadCount > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 99 ? "99+" : formatNumber(unreadCount)}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setFilter("all")}
                className={cn(
                  "flex-1 flex items-center justify-center py-1 text-xs font-semibold transition-colors cursor-pointer",
                  filter === "all"
                    ? "bg-white text-brand-900 shadow-2xs font-bold"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                <span>{t("notifications:allTab")}</span>
              </button>
            </div>
          </div>

          {/* Body Content */}
          <div className="overflow-y-auto flex-1 divide-y divide-slate-100 overscroll-contain">
            {isLoading ? (
              <div className="divide-y divide-slate-100">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="p-3.5 flex items-start gap-3 animate-pulse"
                  >
                    <div className="h-8 w-8 rounded-xl bg-slate-100 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-2.5 bg-slate-100 rounded w-1/3" />
                      <div className="h-3 bg-slate-100 rounded w-3/4" />
                      <div className="h-2.5 bg-slate-100 rounded w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : isError ? (
              <div className="flex flex-col items-center justify-center py-8 px-4 text-center">
                <p className="text-xs font-semibold text-rose-700 mb-2">
                  {t("notifications:loadFailed")}
                </p>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-brand-700 bg-brand-50 hover:bg-brand-100 transition-colors cursor-pointer"
                >
                  <RefreshCw size={12} />
                  <span>{t("notifications:retry")}</span>
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600 mb-3 shadow-2xs">
                  <BellOff size={22} />
                </div>
                <p className="text-sm font-bold text-ink">
                  {filter === "unread"
                    ? t("notifications:noUnread")
                    : t("notifications:emptyTitle")}
                </p>
                <p className="text-xs text-ink-muted mt-1 max-w-[220px]">
                  {t("notifications:popoverEmpty")}
                </p>
                {filter === "unread" && (
                  <button
                    type="button"
                    onClick={() => setFilter("all")}
                    className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-900 transition-colors cursor-pointer"
                  >
                    <span>{t("notifications:viewAllHistory")}</span>
                    <ChevronRight size={13} />
                  </button>
                )}
              </div>
            ) : (
              notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleItemClick(item)}
                  className={cn(
                    "w-full flex items-start gap-3 p-3.5 text-left transition-colors cursor-pointer group relative",
                    item.isRead
                      ? "bg-white hover:bg-slate-50/80"
                      : "bg-brand-50/25 hover:bg-brand-50/50",
                  )}
                >
                  {/* Type Icon */}
                  <div
                    className={cn(
                      "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border",
                      item.isRead
                        ? "border-slate-200 bg-slate-50"
                        : "border-brand-200 bg-white shadow-2xs",
                    )}
                  >
                    {getNotificationIcon(item.type, 15)}
                  </div>

                  {/* Text Container */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span
                        className={cn(
                          "inline-flex items-center rounded border px-1.5 py-0.2 text-[9px] font-bold",
                          getNotificationBadgeStyle(item.type),
                        )}
                      >
                        {getNotificationTypeLabel(item.type)}
                      </span>
                      <span
                        className="text-[10px] text-ink-muted shrink-0"
                        title={formatDateTime(item.createdAt)}
                      >
                        {fromNow(item.createdAt)}
                      </span>
                    </div>

                    <div
                      className={cn(
                        "text-xs leading-snug line-clamp-1",
                        item.isRead
                          ? "font-semibold text-slate-800"
                          : "font-extrabold text-brand-950",
                      )}
                    >
                      {item.title}
                    </div>

                    {item.content && (
                      <p className="text-[11px] text-ink-muted line-clamp-1 mt-0.5">
                        {item.content}
                      </p>
                    )}
                  </div>

                  {/* Unread Indicator */}
                  {!item.isRead && (
                    <span
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600 ring-2 ring-brand-200"
                      aria-label={t("notifications:unread")}
                    />
                  )}
                </button>
              ))
            )}
          </div>

          {/* Footer */}
          <div className="border-t border-line p-2 bg-slate-50/80 backdrop-blur-sm">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                navigate("/notifications");
              }}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 text-xs font-bold text-brand-700 hover:text-brand-900 hover:bg-brand-100/50 rounded-xl transition-colors cursor-pointer"
            >
              <span>{t("notifications:viewAll")}</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Notification Detail Modal for in-place viewing */}
      <NotificationDetailModal
        open={isDetailOpen}
        notification={selectedNotification}
        onClose={closeDetail}
        onMarkAsRead={markAsRead}
      />
    </div>
  );
}
