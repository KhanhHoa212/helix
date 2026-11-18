import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import {
  BellOff,
  Calendar,
  Check,
  CheckCheck,
  ExternalLink,
  Eye,
  Loader2,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/AuthContext";
import { Button, PageHeader } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { notificationsApi } from "@/features/notifications/api/notificationsApi";
import { notificationKeys } from "@/features/notifications/api/notificationKeys";
import type {
  NotificationCategory,
  NotificationItem,
} from "@/features/notifications/types";
import {
  getNotificationIcon,
  getNotificationBadgeStyle,
  getNotificationTypeLabel,
} from "@/features/notifications/utils/notificationHelpers";
import { useNotificationActions } from "@/features/notifications/hooks/useNotificationActions";
import { NotificationDetailModal } from "@/features/notifications/components/NotificationDetailModal";
import { NotificationErrorBoundary } from "@/features/notifications/components/NotificationErrorBoundary";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { formatDateTime, fromNow } from "@/shared/utils/date";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

export default function NotificationCenterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeCategory, setActiveCategory] =
    useState<NotificationCategory>("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [pageNumber, setPageNumber] = useState(1);

  const {
    selectedNotification,
    isDetailOpen,
    markingId,
    isMarkingAll,
    openDetail,
    closeDetail,
    markAsRead,
    markAllAsRead,
    handleNotificationClick,
  } = useNotificationActions();

  const getRoleCta = () => {
    switch (user?.role) {
      case "Mentor":
        return {
          primaryText: t("notifications:cta.teachingDashboard"),
          primaryUrl: "/mentor",
          secondaryText: t("notifications:cta.timetable"),
          secondaryUrl: "/mentor/timetable",
        };
      case "Coordinator":
        return {
          primaryText: t("notifications:cta.coordinatorOverview"),
          primaryUrl: "/coordinator",
          secondaryText: t("notifications:cta.timetable"),
          secondaryUrl: "/coordinator/timetable",
        };
      case "HopeSchoolRepresentative":
        return {
          primaryText: t("notifications:cta.representativeDashboard"),
          primaryUrl: "/hope-school-rep",
          secondaryText: t("notifications:cta.students"),
          secondaryUrl: "/hope-school-rep/students",
        };
      case "Admin":
        return {
          primaryText: t("notifications:cta.adminConsole"),
          primaryUrl: "/admin",
          secondaryText: t("notifications:cta.users"),
          secondaryUrl: "/admin/users",
        };
      case "Student":
      default:
        return {
          primaryText: t("notifications:cta.learningDashboard"),
          primaryUrl: "/student",
          secondaryText: t("notifications:cta.timetable"),
          secondaryUrl: "/student/timetable",
        };
    }
  };
  const roleCta = getRoleCta();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: notificationKeys.list(
      user?.id ?? 0,
      activeCategory,
      unreadOnly,
      pageNumber,
    ),
    queryFn: () =>
      notificationsApi.getNotifications({
        category: activeCategory,
        isRead: unreadOnly ? false : undefined,
        pageNumber,
        pageSize: DEFAULT_PAGE_SIZE,
      }),
    enabled: Boolean(user),
  });

  const handleItemClick = (item: NotificationItem) => {
    void handleNotificationClick(item);
  };

  const notifications = data?.items || [];
  const totalCount = data?.totalCount || 0;
  const totalPages = data?.totalPages || 1;

  return (
    <main className="mx-auto max-w-5xl grid gap-6 p-4 sm:p-6 [&>header]:flex-col [&>header]:gap-3 sm:[&>header]:flex-row sm:[&>header]:gap-8">
      <PageHeader
        eyebrow={t("notifications:eyebrow")}
        title={t("notifications:title")}
        description={t("notifications:intro")}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              icon={isMarkingAll ? Loader2 : CheckCheck}
              onClick={() => void markAllAsRead()}
              disabled={isMarkingAll || totalCount === 0}
              className="text-xs font-semibold"
            >
              {isMarkingAll
                ? t("notifications:marking")
                : t("notifications:markAll")}
            </Button>
          </div>
        }
      />

      {/* Filter and Category Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-line bg-white p-2.5 shadow-2xs">
        {/* Category Tabs */}
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: "all", label: t("notifications:categories.all") },
              { id: "classes", label: t("notifications:categories.classes") },
              {
                id: "assignments",
                label: t("notifications:categories.assignments"),
              },
              { id: "system", label: t("notifications:categories.system") },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveCategory(tab.id);
                setPageNumber(1);
              }}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                activeCategory === tab.id
                  ? "bg-brand-900 text-white shadow-xs"
                  : "text-ink-muted hover:bg-slate-100 hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Unread Toggle */}
        <label className="flex items-center gap-2 px-3 py-1 cursor-pointer select-none text-xs font-semibold text-ink-muted hover:text-ink">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => {
              setUnreadOnly(e.target.checked);
              setPageNumber(1);
            }}
            className="h-4 w-4 rounded border-line text-brand-600 focus:ring-brand-500"
          />
          <span>{t("notifications:unreadOnly")}</span>
        </label>
      </div>

      {/* Notification List State */}
      <NotificationErrorBoundary
        onReset={() => {
          void queryClient.resetQueries({ queryKey: ["notifications"] });
        }}
      >
        {isLoading ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-line bg-white p-16 text-center shadow-xs">
            <DolphinSpinner className="text-brand-600 mb-3" size={32} />
            <p className="text-xs font-bold text-ink-muted">
              {t("notifications:loading")}
            </p>
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50/50 p-12 text-center">
            <p className="text-sm font-bold text-rose-800 mb-3">
              {t("notifications:loadFailed")}
            </p>
            <Button
              variant="secondary"
              onClick={() => refetch()}
              className="text-xs"
            >
              {t("notifications:retry")}
            </Button>
          </div>
        ) : notifications.length === 0 && totalCount === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[24px] border border-line bg-white p-12 text-center shadow-xs">
            <div className="grid h-16 w-16 place-items-center rounded-2xl bg-brand-50 text-brand-700 mb-4 shadow-2xs">
              <BellOff size={28} />
            </div>
            <h2 className="text-lg font-extrabold text-ink mb-1">
              {unreadOnly
                ? t("notifications:noUnread")
                : t("notifications:emptyTitle")}
            </h2>
            <p className="max-w-md text-xs leading-relaxed text-ink-muted mb-6">
              {unreadOnly
                ? t("notifications:emptyUnread")
                : user?.role === "Mentor"
                  ? t("notifications:emptyMentor")
                  : user?.role === "Coordinator"
                    ? t("notifications:emptyCoordinator")
                    : user?.role === "Admin" ||
                        user?.role === "HopeSchoolRepresentative"
                      ? t("notifications:emptySystem")
                      : t("notifications:emptyStudent")}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                variant="primary"
                onClick={() => navigate(roleCta.primaryUrl)}
              >
                {roleCta.primaryText}
              </Button>
              <Button
                variant="secondary"
                icon={Calendar}
                onClick={() => navigate(roleCta.secondaryUrl)}
              >
                {roleCta.secondaryText}
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-2.5">
            {notifications.map((item) => (
              <div
                key={item.id}
                onClick={() => handleItemClick(item)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleItemClick(item);
                  }
                }}
                role="button"
                tabIndex={0}
                className={`group flex items-start justify-between gap-4 rounded-[20px] border p-4 transition-all text-left cursor-pointer ${
                  item.isRead
                    ? "border-line bg-white hover:border-slate-300 hover:shadow-xs"
                    : "border-brand-200 bg-brand-50/20 hover:border-brand-300 hover:bg-brand-50/30 hover:shadow-xs"
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {/* Type Icon Container */}
                  <div
                    className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${
                      item.isRead
                        ? "border-slate-200 bg-slate-50"
                        : "border-brand-200 bg-white shadow-2xs"
                    }`}
                  >
                    {getNotificationIcon(item.type)}
                  </div>

                  <div className="grid min-w-0 gap-1">
                    {/* Category and Unread Tag */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold ${getNotificationBadgeStyle(
                          item.type,
                        )}`}
                      >
                        {getNotificationTypeLabel(item.type)}
                      </span>
                      {!item.isRead && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-600 px-2 py-0.5 text-[9px] font-extrabold text-white">
                          <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                          {t("notifications:new")}
                        </span>
                      )}
                      <span
                        className="text-[11px] text-ink-muted"
                        title={formatDateTime(item.createdAt)}
                      >
                        {fromNow(item.createdAt)}
                      </span>
                    </div>

                    {/* Title & Content */}
                    <h3
                      className={`text-sm leading-snug font-bold ${
                        item.isRead
                          ? "text-ink"
                          : "text-brand-950 font-extrabold"
                      }`}
                    >
                      {item.title}
                    </h3>
                    {item.content && (
                      <p className="text-xs leading-relaxed text-ink-muted line-clamp-2">
                        {item.content}
                      </p>
                    )}
                  </div>
                </div>

                {/* Right Action buttons */}
                <div className="flex items-center gap-1.5 shrink-0 self-center">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openDetail(item);
                    }}
                    title={t("notifications:details")}
                    aria-label={t("notifications:details")}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-ink-muted hover:border-slate-200 hover:bg-white hover:text-brand-700 transition-colors cursor-pointer"
                  >
                    <Eye size={14} />
                  </button>
                  {!item.isRead && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void markAsRead(item);
                      }}
                      disabled={markingId === item.id}
                      title={t("notifications:markRead")}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-ink-muted hover:border-brand-300 hover:text-brand-700 hover:shadow-2xs transition-colors cursor-pointer"
                    >
                      {markingId === item.id ? (
                        <DolphinSpinner size={14} />
                      ) : (
                        <Check size={14} />
                      )}
                    </button>
                  )}
                  {item.linkUrl && (
                    <div
                      title={t("notifications:destination")}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-ink-muted group-hover:border-slate-200 group-hover:bg-white group-hover:text-brand-700 transition-colors"
                    >
                      <ExternalLink size={14} />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        {totalCount > 0 && (
          <div className="flex justify-center">
            <div className="w-full">
              <Pagination
                page={pageNumber}
                totalPages={totalPages}
                totalCount={totalCount}
                pageSize={DEFAULT_PAGE_SIZE}
                onChange={(p: number) => setPageNumber(p)}
              />
            </div>
          </div>
        )}

        {/* Notification Detail Modal */}
        <NotificationDetailModal
          open={isDetailOpen}
          notification={selectedNotification}
          onClose={closeDetail}
          onMarkAsRead={markAsRead}
        />
      </NotificationErrorBoundary>
    </main>
  );
}
