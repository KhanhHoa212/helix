import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import { normalizeApiError } from "@/shared/api/apiError";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { useAuth } from "@/features/auth/AuthContext";
import { hopeSchoolApi } from "../api/hopeSchoolApi";
import StudentAvatar from "./StudentAvatar";

/** Rows shown, so the widget lines up with today's lessons beside it. */
const VISIBLE = 5;

/**
 * Hope students of running classes who are over the 20% absence allowance, most urgent
 * first. Each row opens the class where the details are.
 */
export default function AttendanceRiskAlert() {
  useTranslation("hopeRep");
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["hope-school", user?.id, "attention"],
    queryFn: ({ signal }) => hopeSchoolApi.getAttention(signal),
    staleTime: 60 * 1000,
  });
  const data = query.data;
  const total = data?.total ?? 0;
  const rows = data?.items.slice(0, VISIBLE) ?? [];
  const hidden = total - rows.length;

  return (
    <section className="flex h-full flex-col rounded-xl border border-line bg-white shadow-sm">
      <div className="flex items-start justify-between gap-2 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            <AlertTriangle
              size={18}
              className={total > 0 ? "text-rose-600" : "text-ink-subtle"}
            />
            {tr("hopeRep:riskHeading")}
            {total > 0 ? (
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-800 tabular-nums">
                {formatNumber(total)}
              </span>
            ) : null}
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            {tr("hopeRep:riskIntro")}
          </p>
        </div>
      </div>

      <div className="flex-1 px-2 py-2">
        {query.isPending ? (
          <LoadingState label={tr("hopeRep:riskLoading")} />
        ) : null}
        {query.isError ? (
          <ErrorState
            error={normalizeApiError(query.error)}
            onRetry={() => void query.refetch()}
          />
        ) : null}
        {data && total === 0 ? (
          <p className="m-3 flex items-center gap-2 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">
            <CheckCircle2 size={16} />
            {tr("hopeRep:riskNone")}
          </p>
        ) : null}
        {rows.length > 0 ? (
          <ul className="divide-y divide-line-light">
            {rows.map((item) => (
              <li key={`${item.classId}-${item.studentId}`}>
                <Link
                  to={`/hope-school-rep/classes/${item.classId}`}
                  className="group flex items-center gap-3 rounded-lg h-16 px-3 transition-colors hover:bg-rose-50/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                >
                  <StudentAvatar name={item.fullName} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink group-hover:text-rose-800">
                      {item.fullName}
                    </span>
                    <span
                      className="block truncate text-[11px] text-ink-muted"
                      title={item.className}
                    >
                      {item.className}
                    </span>
                  </span>
                  {/* Reasons on the right keep every row the same height. */}
                  <span className="flex shrink-0 flex-col items-end gap-1 text-[11px] font-semibold text-rose-700">
                    {item.absence.exceedsLimit ? (
                      <span className="tabular-nums">
                        {tr("hopeRep:riskAbsentShort", {
                          absences: item.absence.absences,
                          allowed: item.absence.allowedAbsences,
                        })}
                      </span>
                    ) : null}
                  </span>
                  <ChevronRight
                    size={15}
                    className="shrink-0 text-ink-subtle group-hover:text-rose-700"
                  />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="border-t border-line px-5 py-3 text-xs">
        {hidden > 0 ? (
          <span className="text-ink-muted">
            {tr("hopeRep:riskMore", { count: formatNumber(hidden) })}{" "}
          </span>
        ) : null}
        <Link
          to="/hope-school-rep/classes?status=InProgress"
          className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:text-brand-900"
        >
          {tr("hopeRep:viewRunningClasses")}
          <ArrowRight size={13} />
        </Link>
      </div>
    </section>
  );
}
