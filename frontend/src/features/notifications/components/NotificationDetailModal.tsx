import { useTranslation } from "@/shared/i18n";
import { useNavigate } from "react-router-dom";
import {
  ExternalLink,
  ArrowRight,
  Clock,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { Modal, Button } from "@/components/ui";
import type { NotificationItem } from "../types";
import {
  getNotificationIcon,
  getNotificationBadgeStyle,
  getNotificationTypeLabel,
  isSafeInternalRoute,
  isSafeExternalUrl,
} from "../utils/notificationHelpers";
import { formatDateTime, fromNow } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";

export interface NotificationDetailModalProps {
  notification: NotificationItem | null;
  open: boolean;
  onClose: () => void;
  onMarkAsRead?: (item: NotificationItem) => Promise<unknown> | void;
}

export function NotificationDetailModal({
  notification,
  open,
  onClose,
  onMarkAsRead,
}: NotificationDetailModalProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  if (!notification) return null;

  const hasSafeInternal = isSafeInternalRoute(notification.linkUrl);
  const hasSafeExternal = isSafeExternalUrl(notification.linkUrl);

  const handleNavigate = () => {
    if (!notification.linkUrl) return;
    if (!notification.isRead && onMarkAsRead) {
      void onMarkAsRead(notification);
    }
    onClose();
    if (hasSafeInternal) {
      navigate(notification.linkUrl);
    } else if (hasSafeExternal) {
      window.open(notification.linkUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={
        <div className="flex items-center gap-3 text-left">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-brand-200 bg-brand-50 shadow-2xs">
            {getNotificationIcon(notification.type, 20)}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-0.5">
              <span
                className={cn(
                  "inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-bold",
                  getNotificationBadgeStyle(notification.type),
                )}
              >
                {getNotificationTypeLabel(notification.type)}
              </span>
              <span className="flex items-center gap-1 text-[11px] text-ink-muted">
                <Clock size={12} />
                {fromNow(notification.createdAt)}
              </span>
            </div>
            <h3 className="text-base font-bold text-ink leading-snug break-words">
              {notification.title}
            </h3>
          </div>
        </div>
      }
      footer={
        <div className="flex flex-wrap gap-3 items-center justify-between w-full">
          <div>
            {!notification.isRead && onMarkAsRead ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onMarkAsRead(notification)}
              >
                {t("notifications:markRead")}
              </Button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={onClose}>
              {t("notifications:close")}
            </Button>
            {(hasSafeInternal || hasSafeExternal) && (
              <Button size="sm" variant="primary" onClick={handleNavigate}>
                <span>
                  {hasSafeInternal
                    ? t("notifications:goToPage")
                    : t("notifications:openLink")}
                </span>
                {hasSafeInternal ? (
                  <ArrowRight size={14} />
                ) : (
                  <ExternalLink size={14} />
                )}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4 pt-1">
        {/* Full Message Content */}
        <div className="rounded-xl border border-line bg-slate-50/70 p-4">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-muted mb-2">
            {t("notifications:messageContent")}
          </h4>
          <div className="text-sm leading-relaxed text-slate-800 whitespace-pre-wrap select-text break-words">
            {notification.content || t("notifications:noContent")}
          </div>
        </div>

        {/* Metadata Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted px-1">
          <div className="flex items-center gap-1.5">
            <span>{t("notifications:sent")}</span>
            <span className="font-semibold text-slate-700">
              {formatDateTime(notification.createdAt)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span>{t("notifications:readStatus")}</span>
            {notification.isRead ? (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <CheckCircle2 size={13} className="text-emerald-600" />
                {t("notifications:read")}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-semibold text-brand-700">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-600" />
                {t("notifications:unread")}
              </span>
            )}
          </div>
        </div>

        {/* Destination link card if present */}
        {notification.linkUrl && (
          <div className="rounded-xl border border-brand-100 bg-brand-50/40 p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0 text-xs">
              <div className="font-semibold text-brand-950">
                {t("notifications:destination")}
              </div>
              <div className="truncate text-brand-700 text-[11px] mt-0.5 font-mono">
                {notification.linkUrl}
              </div>
            </div>
            {hasSafeInternal ? (
              <Button
                size="sm"
                variant="primary"
                onClick={handleNavigate}
                className="shrink-0 text-xs"
              >
                <span>{t("notifications:goToPage")}</span>
                <ArrowRight size={13} />
              </Button>
            ) : hasSafeExternal ? (
              <Button
                size="sm"
                variant="primary"
                onClick={handleNavigate}
                className="shrink-0 text-xs"
              >
                <span>{t("notifications:openLink")}</span>
                <ExternalLink size={13} />
              </Button>
            ) : (
              <div className="flex items-center gap-1 text-xs text-amber-700 font-semibold shrink-0">
                <AlertTriangle size={14} />
                <span>{t("notifications:unsupportedLink")}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
