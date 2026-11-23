import { memo } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/shared/utils";
import { useTranslation } from "@/shared/i18n";
import { splitAuditDetails } from "@/features/admin/utils/auditDisplay";

interface AuditFormattedDetailsProps {
  details?: string | null;
  className?: string;
  compact?: boolean;
  maxLines?: number;
}

function formatKnownValue(field: string, value: string): string {
  const key = field.trim().toLowerCase();
  if (key === "durationms") {
    const ms = Number(value);
    if (Number.isFinite(ms)) {
      return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`;
    }
  }
  if (key === "format") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "xlsx") return "Excel (.xlsx)";
    if (normalized === "csv") return "CSV (.csv)";
  }
  return value;
}

function getValueStyle(field: string, value: string): string {
  const f = field.toLowerCase();
  const v = value.toLowerCase();

  if (f === "role") {
    return "bg-purple-100 text-purple-800 border-purple-200";
  }
  if (f === "accounts" || f === "exported") {
    return "bg-teal-100 text-teal-800 border-teal-200";
  }
  if (f === "status") {
    if (v === "active")
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    if (v === "inactive") return "bg-rose-100 text-rose-800 border-rose-200";
    return "bg-amber-100 text-amber-800 border-amber-200";
  }
  return "bg-brand-50 text-brand-900 border-brand-200";
}

export const AuditFormattedDetails = memo(function AuditFormattedDetails({
  details,
  className,
  compact = false,
  maxLines = 2,
}: AuditFormattedDetailsProps) {
  const { t } = useTranslation("admin");
  const lines = splitAuditDetails(details);

  if (
    !details ||
    lines.length === 0 ||
    (lines.length === 1 && lines[0] === "—")
  ) {
    return (
      <span className="text-xs text-ink-subtle italic">
        {t("audit.noChangeDetails")}
      </span>
    );
  }

  const visibleLines = compact ? lines.slice(0, maxLines) : lines;
  const remainingCount = lines.length - visibleLines.length;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {visibleLines.map((line, idx) => {
        // Match Field: Old -> New or Field: Old → New
        const diffMatch = line.match(/^([^:]+):\s*(.*?)\s*(?:->|→)\s*(.*)$/);
        if (diffMatch) {
          const [, field, oldVal, newVal] = diffMatch;
          return (
            <div
              key={idx}
              className="inline-flex flex-wrap items-center gap-1.5 text-xs text-ink"
            >
              <span className="font-semibold text-ink-muted bg-slate-100 px-1.5 py-0.5 rounded text-[11px] border border-slate-200">
                {field}
              </span>
              <span className="line-through text-slate-400 text-[11px] font-mono px-1">
                {oldVal || "None"}
              </span>
              <ArrowRight
                className="w-3 h-3 text-brand-600 shrink-0"
                aria-hidden="true"
              />
              <span
                className={cn(
                  "font-semibold text-[11px] px-1.5 py-0.5 rounded border",
                  getValueStyle(field, newVal),
                )}
              >
                {formatKnownValue(field, newVal)}
              </span>
            </div>
          );
        }

        // Match Field: Value
        const kvMatch = line.match(/^([^:]+):\s*(.*)$/);
        if (kvMatch) {
          const [, field, val] = kvMatch;
          return (
            <div key={idx} className="inline-flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-ink-muted bg-slate-100 px-1.5 py-0.5 rounded text-[11px] border border-slate-200">
                {field}
              </span>
              <span
                className={cn(
                  "font-semibold text-[11px] px-1.5 py-0.5 rounded border",
                  getValueStyle(field, val),
                )}
              >
                {formatKnownValue(field, val)}
              </span>
            </div>
          );
        }

        return (
          <span key={idx} className="text-xs text-ink truncate font-mono">
            {line}
          </span>
        );
      })}

      {compact && remainingCount > 0 ? (
        <span className="text-[11px] text-ink-subtle font-medium italic">
          +{remainingCount} more
        </span>
      ) : null}
    </div>
  );
});
