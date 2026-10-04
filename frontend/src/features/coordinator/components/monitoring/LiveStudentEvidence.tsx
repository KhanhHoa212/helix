import { useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  CalendarX2,
  CircleHelp,
  ClipboardX,
  UsersRound,
} from "lucide-react";
import Pagination from "@/components/common/Pagination";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import {
  WidgetState,
  Percent,
  type InspectSample,
} from "@/features/coordinator/components/dashboard-preview/PreviewPrimitives";
import type { LiveResource } from "@/features/coordinator/components/dashboard-preview/OperationsWidgets";
import {
  percentage,
  dateLabel,
} from "@/features/coordinator/dashboard-preview/sampleData";
import {
  attendanceTotals,
  assignmentTotal,
  type CoordinatorStudentEvidence,
} from "@/features/coordinator/types/monitoring";
import {
  Avatar,
  KpiTile,
  Panel,
  Pill,
  ProgressBar,
  tableClass,
} from "@/features/coordinator/components/monitoring/MonitoringUi";

export function LiveStudentEvidence({
  resource,
  inspect,
  demo = false,
}: {
  resource: LiveResource<CoordinatorStudentEvidence>;
  inspect: InspectSample;
  demo?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const value = resource.data;
  if (resource.loading || resource.error || !value)
    return (
      <WidgetState
        loading={resource.loading}
        error={resource.error || !resource.loading}
        retry={resource.retry}
      />
    );
  const page = value.students;
  const changePage = (number: number, size = page.pageSize) => {
    const next = new URLSearchParams(params);
    next.set("page", String(number));
    next.set("pageSize", String(size));
    setParams(next, { replace: true });
  };
  const onPage = page.items.reduce(
    (sum, item) => ({
      absent: sum.absent + item.attendance.absent,
      unknown: sum.unknown + item.attendance.unrecorded,
      missing: sum.missing + item.assignments.missing,
    }),
    { absent: 0, unknown: 0, missing: 0 },
  );
  const students = new Set(page.items.map((item) => item.studentId)).size;
  return (
    <div className="space-y-5" aria-label="Student support evidence">
      <div className="grid grid-cols-4 gap-4">
        <KpiTile
          icon={UsersRound}
          label="Student × class rows"
          value={page.totalCount}
          caption={`${students} students on this page · ordered by absences, then missing work`}
        />
        <KpiTile
          icon={CalendarX2}
          label="Recorded absences"
          value={onPage.absent}
          caption="Across rows on this page"
          tone="danger"
        />
        <KpiTile
          icon={ClipboardX}
          label="Missing work"
          value={onPage.missing}
          caption="Due assignments not submitted · this page"
          tone="warning"
        />
        <KpiTile
          icon={CircleHelp}
          label="Unknown attendance"
          value={onPage.unknown}
          caption="Not recorded yet — never counted as absence"
          tone="neutral"
        />
      </div>

      <Panel
        icon={UsersRound}
        demo={demo}
        title="Student learning evidence"
        description={`${dateLabel(value.fromDate, true)} – ${dateLabel(value.toDate, true)} · Student × class rows. This is not a risk classification.`}
      >
        {!page.items.length ? (
          <WidgetState empty="No student learning evidence in this scope. No evidence does not mean no risk." />
        ) : (
          <table className={tableClass}>
            <caption className="sr-only">
              Student evidence, not risk scores
            </caption>
            <thead>
              <tr>
                <th>Student / Class</th>
                <th>Attendance</th>
                <th>Absent / Unknown</th>
                <th>Due work</th>
                <th className="text-right">Evidence</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((item) => {
                const a = attendanceTotals(item.attendance);
                const due = assignmentTotal(item.assignments);
                const submitted = due - item.assignments.missing;
                return (
                  <tr key={`${item.studentId}-${item.classId}`}>
                    <td className="pr-4">
                      <div className="flex items-center gap-3">
                        <Avatar name={item.name} />
                        <div className="min-w-0">
                          <strong className="block text-sm text-brand-950">
                            {item.name}
                          </strong>
                          <AcademicEntityLink
                            to={coordinatorRoutes.classStudents(item.classId)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:text-brand-900 hover:underline"
                          >
                            <span>{item.className} roster</span>
                            <ArrowRight size={11} className="text-ink-muted" />
                          </AcademicEntityLink>
                          <p className="max-w-[240px] truncate text-[11px] text-ink-subtle">
                            {item.courseName} · {item.programName}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="pr-4">
                      <div className="min-w-[110px]">
                        <div className="flex items-baseline justify-between gap-2">
                          <strong className="text-brand-950">
                            <Percent
                              value={percentage(a.attended, a.recorded)}
                            />
                          </strong>
                          <span className="text-[11px] text-ink-subtle">
                            {a.attended}/{a.recorded}
                          </span>
                        </div>
                        <ProgressBar
                          value={percentage(a.attended, a.recorded)}
                          className="mt-1.5 !h-1.5"
                        />
                      </div>
                    </td>
                    <td className="pr-4">
                      <div className="flex flex-wrap gap-1.5">
                        <Pill
                          tone={item.attendance.absent ? "danger" : "neutral"}
                        >
                          {item.attendance.absent} absent
                        </Pill>
                        <Pill>{item.attendance.unrecorded} unknown</Pill>
                      </div>
                    </td>
                    <td className="pr-4">
                      <div className="min-w-[110px]">
                        <div className="flex items-baseline justify-between gap-2">
                          <strong className="text-brand-950">
                            {submitted}/{due}
                          </strong>
                          <span className="text-[11px] text-ink-subtle">
                            submitted
                          </span>
                        </div>
                        <ProgressBar
                          value={percentage(submitted, due)}
                          tone="success"
                          className="mt-1.5 !h-1.5"
                        />
                        {item.assignments.missing > 0 && (
                          <p className="mt-1 text-[11px] font-semibold text-[#c2481c]">
                            {item.assignments.missing} missing
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="text-right">
                      <button
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 transition hover:border-brand-600/40 hover:bg-brand-50 focus-visible:outline-brand-600"
                        onClick={(event) =>
                          inspect(
                            {
                              live: !demo,
                              title: `${item.name} · ${item.className}`,
                              description: demo
                                ? "Demo evidence for UX review, not a diagnosis."
                                : "Recorded evidence for the selected period, not a diagnosis.",
                              facts: [
                                {
                                  label:
                                    "Attendance: present / late / absent / excused",
                                  value: `${item.attendance.present} / ${item.attendance.late} / ${item.attendance.absent} / ${item.attendance.excused}`,
                                },
                                {
                                  label: "Unrecorded attendance",
                                  value: String(item.attendance.unrecorded),
                                },
                                {
                                  label:
                                    "Due / missing assignment opportunities",
                                  value: `${due} / ${item.assignments.missing}`,
                                },
                                {
                                  label:
                                    "Awaiting grade / unreleased / returned",
                                  value: `${item.assignments.awaitingGrade} / ${item.assignments.unreleased} / ${item.assignments.returned}`,
                                },
                              ],
                              note: value.eligibilityNote,
                            },
                            event.currentTarget,
                          )
                        }
                      >
                        <span>Inspect</span>
                        <ArrowRight size={12} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <Pagination
          page={page.pageNumber}
          pageSize={page.pageSize}
          totalPages={page.totalPages}
          totalCount={page.totalCount}
          onChange={changePage}
          onPageSizeChange={(size) => changePage(1, size)}
        />
        <p className="mt-3 text-[11px] leading-relaxed text-ink-subtle">
          Only students with retained attendance or due-work opportunities
          appear. A student may appear in multiple classes. Missing enrollment
          history and unknown attendance are not converted into absence, missing
          work or risk scores.
        </p>
      </Panel>
    </div>
  );
}
