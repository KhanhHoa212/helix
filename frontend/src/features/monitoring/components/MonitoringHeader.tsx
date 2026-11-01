import type { ReactNode } from "react";
import { useTranslation, getLocale } from "@/shared/i18n";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui";
export function MonitoringHeader({
  title,
  description,
  asOf,
  refreshing,
  onRefresh,
  action,
  navigation,
}: {
  title: string;
  description: string;
  asOf?: string;
  refreshing: boolean;
  onRefresh: () => void;
  action?: ReactNode;
  navigation?: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-brand-950">
          {title}
        </h1>
        <p className="mt-1 max-w-xl text-sm leading-relaxed text-ink-muted">
          {description}
        </p>
      </div>
      {navigation && <div className="order-3 w-full min-w-0">{navigation}</div>}
      <div className="min-w-0 max-w-full text-left sm:text-right">
        <div className="flex flex-wrap items-center justify-end gap-2">
          {action}
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            className="min-w-24"
            disabled={refreshing}
            onClick={onRefresh}
          >
            {refreshing
              ? t("monitoring:refreshingLive")
              : t("monitoring:refreshLive")}
          </Button>
        </div>
        <p className="mt-1 text-xs text-ink-subtle">
          {asOf
            ? t("monitoring:snapshot", {
                time: new Intl.DateTimeFormat(getLocale(), {
                  timeZone: "Asia/Ho_Chi_Minh",
                  dateStyle: "medium",
                  timeStyle: "short",
                }).format(new Date(asOf)),
              })
            : t("monitoring:noTimestamp")}
        </p>
      </div>
    </header>
  );
}
