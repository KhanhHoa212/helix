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
  return (
    <header className="flex items-start justify-between gap-6 py-1">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-brand-950">
          {title}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">{description}</p>
      </div>
      <div className="shrink-0 text-right">
        <Button
          variant="secondary"
          size="sm"
          icon={RefreshCw}
          disabled={refreshing || demo}
          onClick={onRefresh}
        >
          {demo
            ? "Demo data"
            : refreshing
              ? "Refreshing live data…"
              : "Refresh live data"}
        </Button>
        <p className="mt-2 text-[10px] text-ink-subtle">
          {demo
            ? "Fictional demo snapshot · not live"
            : asOf
              ? `Live snapshot ${new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "medium", timeStyle: "short" }).format(new Date(asOf))} · Vietnam time`
              : "Live timestamp unavailable"}
        </p>
      </div>
    </header>
  );
}
