import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  FileSpreadsheet,
  UserX,
  CalendarX2,
  CalendarRange,
  CheckCircle2,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Filter,
} from "lucide-react";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { formatDate } from "@/shared/utils/date";
import type { CoordinatorOverview } from "@/features/coordinator/types";
import type { ImportBatchSummary } from "@/features/student-imports/types";

type IssueFilter = "all" | "mentor" | "schedule" | "period";

export function OverviewActionCenter({
  overview,
  overviewLoading = false,
  intakeBatches,
  intakeTotal = 0,
  intakeLoading = false,
}: {
  overview: CoordinatorOverview | null | undefined;
  overviewLoading?: boolean;
  intakeBatches?: ImportBatchSummary[];
  intakeTotal?: number;
  intakeLoading?: boolean;
}) {
  const [activeTab, setActiveTab] = useState<"setup" | "intake">("setup");
  const [issueFilter, setIssueFilter] = useState<IssueFilter>("all");
  const [expanded, setExpanded] = useState(false);

  const attentionItems = useMemo(
    () => overview?.attention || [],
    [overview?.attention],
  );
  const intakeItems = intakeBatches || [];

  const attentionCount = overview
    ? overview.classesNeedingSetupCount - overview.preparationClassesCount
    : 0;

  // Filter issue items
  const filteredIssues = useMemo(() => {
    if (issueFilter === "mentor") {
      return attentionItems.filter((item) => item.missingMentor);
    }
    if (issueFilter === "schedule") {
      return attentionItems.filter((item) => item.missingSchedule);
    }
    if (issueFilter === "period") {
      return attentionItems.filter((item) => item.missingPeriod);
    }
    return attentionItems;
  }, [attentionItems, issueFilter]);

  // Issue counts by type
  const missingMentorCount = useMemo(
    () => attentionItems.filter((i) => i.missingMentor).length,
    [attentionItems],
  );
  const missingScheduleCount = useMemo(
    () => attentionItems.filter((i) => i.missingSchedule).length,
    [attentionItems],
  );
  const missingPeriodCount = useMemo(
    () => attentionItems.filter((i) => i.missingPeriod).length,
    [attentionItems],
  );

  const displayedIssues = expanded
    ? filteredIssues
    : filteredIssues.slice(0, 5);
  const hasMore = filteredIssues.length > 5;

  return (
    <section
      id="action-center"
      aria-label="Action center"
      className="scroll-mt-6 rounded-[22px] border border-slate-200/90 bg-white p-5 shadow-[0_4px_20px_rgb(6,43,74,0.03)] sm:p-6"
    >
      {/* Header with Switcher Tabs */}
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-50 text-amber-700 ring-1 ring-amber-700/10">
              <AlertCircle size={16} aria-hidden="true" />
            </span>
            <h2 className="text-base font-bold tracking-tight text-brand-950 sm:text-lg">
              Action Center
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Immediate setup gaps and incoming roster batches requiring your
            action.
          </p>
        </div>

        {/* Tab switch */}
        <div
          role="tablist"
          aria-label="Action categories"
          className="inline-flex self-start sm:self-auto rounded-xl bg-slate-100/90 p-1"
        >
          <button
            role="tab"
            aria-selected={activeTab === "setup"}
            onClick={() => setActiveTab("setup")}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              activeTab === "setup"
                ? "bg-white text-brand-950 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span>Class Setup</span>
            {attentionCount > 0 && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                {attentionCount}
              </span>
            )}
          </button>

          <button
            role="tab"
            aria-selected={activeTab === "intake"}
            onClick={() => setActiveTab("intake")}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              activeTab === "intake"
                ? "bg-white text-brand-950 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span>Student Intake</span>
            {intakeTotal > 0 && (
              <span className="rounded-full bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold text-brand-800">
                {intakeTotal}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Tab 1: Class Setup Issues */}
      {activeTab === "setup" && (
        <div className="pt-3.5">
          {/* Quick Filter Chips (helps coordinator isolate problem types quickly) */}
          {attentionItems.length > 0 && (
            <div className="mb-3.5 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-bold text-slate-400">
                <Filter size={12} />
                <span>Filter:</span>
              </span>

              <button
                type="button"
                onClick={() => setIssueFilter("all")}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                  issueFilter === "all"
                    ? "bg-slate-900 text-white shadow-2xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/80"
                }`}
              >
                All ({attentionItems.length})
              </button>

              {missingMentorCount > 0 && (
                <button
                  type="button"
                  onClick={() => setIssueFilter("mentor")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                    issueFilter === "mentor"
                      ? "bg-indigo-700 text-white shadow-2xs"
                      : "bg-indigo-50/80 text-indigo-700 hover:bg-indigo-100/80"
                  }`}
                >
                  <UserX size={11} />
                  <span>Missing Mentor ({missingMentorCount})</span>
                </button>
              )}

              {missingScheduleCount > 0 && (
                <button
                  type="button"
                  onClick={() => setIssueFilter("schedule")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                    issueFilter === "schedule"
                      ? "bg-sky-700 text-white shadow-2xs"
                      : "bg-sky-50/80 text-sky-700 hover:bg-sky-100/80"
                  }`}
                >
                  <CalendarX2 size={11} />
                  <span>No Sessions ({missingScheduleCount})</span>
                </button>
              )}

              {missingPeriodCount > 0 && (
                <button
                  type="button"
                  onClick={() => setIssueFilter("period")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                    issueFilter === "period"
                      ? "bg-amber-700 text-white shadow-2xs"
                      : "bg-amber-50/80 text-amber-800 hover:bg-amber-100/80"
                  }`}
                >
                  <CalendarRange size={11} />
                  <span>Missing Period ({missingPeriodCount})</span>
                </button>
              )}
            </div>
          )}

          {overviewLoading ? (
            <div className="space-y-3 py-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-16 rounded-xl bg-slate-50 motion-safe:animate-pulse"
                />
              ))}
            </div>
          ) : filteredIssues.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-600/10">
                <CheckCircle2 size={24} />
              </span>
              <h3 className="mt-3 text-sm font-bold text-slate-800">
                {issueFilter === "all"
                  ? "All operational classes are ready"
                  : "No classes match this filter"}
              </h3>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                {issueFilter === "all"
                  ? "No active or upcoming classes have missing mentors, schedules, or term periods."
                  : "Try selecting another category or view all classes."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {displayedIssues.map((item) => {
                const targetHash = item.missingMentor
                  ? "mentor"
                  : item.missingPeriod
                    ? "period"
                    : "schedule";

                const buttonLabel = item.missingMentor
                  ? "Assign mentor"
                  : item.missingPeriod
                    ? "Set period"
                    : "Configure schedule";

                return (
                  <div
                    key={item.classId}
                    className="group flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between transition-colors hover:bg-slate-50/70 rounded-xl px-2.5 -mx-2.5"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700 mt-0.5 transition-colors group-hover:bg-white group-hover:shadow-2xs">
                        {item.missingMentor ? (
                          <UserX size={17} className="text-indigo-600" />
                        ) : item.missingPeriod ? (
                          <CalendarRange size={17} className="text-amber-600" />
                        ) : (
                          <CalendarX2 size={17} className="text-sky-600" />
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={coordinatorRoutes.class(item.classId)}
                            className="font-bold text-sm text-brand-950 hover:text-brand-700 hover:underline"
                          >
                            {item.className}
                          </Link>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {item.courseName} · {item.programName}
                        </p>

                        {/* Semantic Color Badges */}
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {item.missingMentor && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50/90 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 border border-indigo-200/70">
                              <UserX size={11} />
                              <span>Missing mentor</span>
                            </span>
                          )}
                          {item.missingPeriod && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50/90 px-2 py-0.5 text-[11px] font-semibold text-amber-800 border border-amber-200/70">
                              <CalendarRange size={11} />
                              <span>Missing period</span>
                            </span>
                          )}
                          {item.missingSchedule && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-sky-50/90 px-2 py-0.5 text-[11px] font-semibold text-sky-700 border border-sky-200/70">
                              <CalendarX2 size={11} />
                              <span>No sessions</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <Link
                      to={`${coordinatorRoutes.classSetup(item.classId)}#${targetHash}`}
                      className="self-start sm:self-auto shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-brand-800 shadow-2xs transition hover:border-brand-400 hover:bg-brand-50 hover:text-brand-900 focus-visible:outline-brand-600"
                    >
                      <span>{buttonLabel}</span>
                      <ArrowRight size={13} />
                    </Link>
                  </div>
                );
              })}

              {/* Expand / Collapse Control */}
              {hasMore && (
                <div className="pt-3 text-center">
                  <button
                    type="button"
                    onClick={() => setExpanded(!expanded)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-white hover:text-slate-900 hover:shadow-2xs"
                  >
                    {expanded ? (
                      <>
                        <span>Show top 5 items only</span>
                        <ChevronUp size={14} />
                      </>
                    ) : (
                      <>
                        <span>
                          Show all {filteredIssues.length} items (
                          {filteredIssues.length - 5} more)
                        </span>
                        <ChevronDown size={14} />
                      </>
                    )}
                  </button>
                </div>
              )}

              <div className="pt-3 flex items-center justify-between text-xs">
                <span className="text-slate-400 text-[11px]">
                  Showing {displayedIssues.length} of {filteredIssues.length}{" "}
                  filtered issues
                </span>
                <Link
                  to={coordinatorRoutes.monitoringTab("operations")}
                  className="font-semibold text-brand-700 hover:underline inline-flex items-center gap-1"
                >
                  <span>Operational capacity in Monitoring</span>
                  <ArrowRight size={12} />
                </Link>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Pending Student Intake */}
      {activeTab === "intake" && (
        <div className="pt-3.5">
          {intakeLoading ? (
            <div className="space-y-3 py-3">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-16 rounded-xl bg-slate-50 motion-safe:animate-pulse"
                />
              ))}
            </div>
          ) : intakeItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-600/10">
                <CheckCircle2 size={24} />
              </span>
              <h3 className="mt-3 text-sm font-bold text-slate-800">
                No pending import requests
              </h3>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                All student rosters submitted by Hope School representatives
                have been processed.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {intakeItems.map((batch) => (
                <div
                  key={batch.id}
                  className="group flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between transition-colors hover:bg-slate-50/70 rounded-xl px-2.5 -mx-2.5"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-700/10 mt-0.5">
                      <FileSpreadsheet size={17} />
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-sm text-brand-950">
                        {batch.fileName || "Student import roster"}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Submitted by{" "}
                        <span className="font-medium text-slate-700">
                          {batch.submittedByName}
                        </span>{" "}
                        · {formatDate(batch.createdAt, "D MMM YYYY")}
                      </p>
                      <span className="mt-1.5 inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {batch.totalRecords}{" "}
                        {batch.totalRecords === 1
                          ? "student record"
                          : "student records"}
                      </span>
                    </div>
                  </div>

                  <Link
                    to={`/coordinator/import-reviews/${batch.id}`}
                    className="self-start sm:self-auto shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50/60 px-3.5 py-1.5 text-xs font-semibold text-brand-800 shadow-2xs transition hover:border-brand-400 hover:bg-brand-100/80 focus-visible:outline-brand-600"
                  >
                    <span>Review roster</span>
                    <ArrowRight size={13} />
                  </Link>
                </div>
              ))}

              <div className="pt-3 text-right">
                <Link
                  to="/coordinator/import-reviews"
                  className="text-xs font-semibold text-brand-700 hover:underline"
                >
                  View all intake batches →
                </Link>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
