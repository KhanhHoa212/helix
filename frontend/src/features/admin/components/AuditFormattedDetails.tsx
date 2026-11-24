import { memo } from "react";
import { ArrowRight, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/shared/utils";
import { useTranslation } from "@/shared/i18n";
import {
  formatAuditField,
  formatAuditLine,
  formatAuditValue,
  splitAuditDetails,
} from "@/features/admin/utils/auditDisplay";

interface AuditFormattedDetailsProps {
  details?: string | null;
  className?: string;
  compact?: boolean;
  maxLines?: number;
}

function getValueStyle(field: string, value: string): string {
  const f = field.toLowerCase();
  const v = value.toLowerCase();

  if (f === "role") {
    return "bg-purple-100 text-purple-800 border-purple-200";
  }
  if (f === "accounts" || f === "exported" || f === "enrollments") {
    return "bg-teal-100 text-teal-800 border-teal-200";
  }
  if (f === "status") {
    if (v.includes("active"))
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    if (v.includes("inactive") || v.includes("rejected"))
      return "bg-rose-100 text-rose-800 border-rose-200";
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
          const translatedField = formatAuditField(field);
          const formattedOld =
            formatAuditValue(field, oldVal) || t("audit.detailsNone");
          const formattedNew = formatAuditValue(field, newVal);
          return (
            <div
              key={idx}
              className="inline-flex flex-wrap items-center gap-1.5 text-xs text-ink"
            >
              <span className="font-semibold text-ink-muted bg-slate-100 px-1.5 py-0.5 rounded text-[11px] border border-slate-200">
                {translatedField}
              </span>
              <span className="line-through text-slate-400 text-[11px] font-mono px-1">
                {formattedOld}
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
                {formattedNew}
              </span>
            </div>
          );
        }

        // Match Field: Value
        const kvMatch = line.match(/^([^:]+):\s*(.*)$/);
        if (kvMatch) {
          const [, field, val] = kvMatch;
          const translatedField = formatAuditField(field);
          const formattedVal = formatAuditValue(field, val);

          // If the field is Class and contains (ID: X), provide a clickable direct link
          const isClassField = field.trim().toLowerCase() === "class";
          const classIdMatch = /(?:\(ID:\s*|#)(\d+)\)?/.exec(val);
          const classId = isClassField && classIdMatch ? classIdMatch[1] : null;

          return (
            <div key={idx} className="inline-flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-ink-muted bg-slate-100 px-1.5 py-0.5 rounded text-[11px] border border-slate-200">
                {translatedField}
              </span>
              {classId ? (
                <Link
                  to={`/admin/academic/classes/${classId}`}
                  onClick={(e) => e.stopPropagation()}
                  className={cn(
                    "inline-flex items-center gap-1 font-semibold text-[11px] px-1.5 py-0.5 rounded border transition-colors hover:bg-brand-100 hover:text-brand-950",
                    getValueStyle(field, val),
                  )}
                  title={t("audit.openClassTooltip", { id: classId })}
                >
                  <span>{formattedVal}</span>
                  <ExternalLink className="w-3 h-3 text-brand-700 shrink-0" />
                </Link>
              ) : (
                <span
                  className={cn(
                    "font-semibold text-[11px] px-1.5 py-0.5 rounded border",
                    getValueStyle(field, val),
                  )}
                >
                  {formattedVal}
                </span>
              )}
            </div>
          );
        }

        const formattedLine = formatAuditLine(line);
        return (
          <span
            key={idx}
            className="text-xs text-ink truncate font-medium text-ink-muted"
          >
            {formattedLine}
          </span>
        );
      })}

      {compact && remainingCount > 0 ? (
        <span className="text-[11px] text-ink-subtle font-medium italic">
          {t("audit.detailsMore", { count: remainingCount })}
        </span>
      ) : null}
    </div>
  );
});
