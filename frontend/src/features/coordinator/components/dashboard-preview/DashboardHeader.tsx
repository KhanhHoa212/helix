import { useTranslation, getLocale } from "@/shared/i18n";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui";
export function DashboardHeader({
  title,
  description,
  asOf,
  refreshing,
  onRefresh,
  demo = false,
}: {
  title: string;
  description: string;
  asOf?: string;
  refreshing: boolean;
  onRefresh: () => void;
  demo?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <header className="flex flex-wrap items-start justify-between gap-6 py-1">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-brand-950">
          {title}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">{description}</p>
      </div>
      <div className="min-w-0 max-w-full text-left sm:text-right">
        <Button
          variant="secondary"
          size="sm"
          icon={RefreshCw}
          disabled={refreshing || demo}
          onClick={onRefresh}
        >
          {demo
            ? t("monitoring:demo")
            : refreshing
              ? t("monitoring:refreshingLive")
              : t("monitoring:refreshLive")}
        </Button>
        <p className="mt-2 text-[10px] text-ink-subtle">
          {demo
            ? t("monitoring:demoSnapshot")
            : asOf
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
