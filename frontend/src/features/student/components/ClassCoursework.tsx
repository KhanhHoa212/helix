import type { Session } from "@/features/sessions/types";
import { formatDate } from "@/shared/utils/date";
import { filterClassCoursework } from "@/features/student/courseworkModel";
import Pagination from "@/components/common/Pagination";
import { studentSkillName } from "@/features/student/i18n";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  DataTable,
  StatusBadge,
  type DataTableColumn,
} from "@/components/ui";
import { SelectControl } from "@/components/common/SelectControl";
import type { Assignment } from "@/features/assignments/types";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";

/** One class roster for work, submissions and released feedback, including legacy unlinked work. */
export function ClassCoursework({
  tasks,
  sessionId,
  grades = false,
  onSelect,
  focusAssignmentId,
  sessions = [],
}: {
  tasks: Assignment[];
  sessionId?: number;
  grades?: boolean;
  onSelect?: (assignment: Assignment) => void;
  focusAssignmentId?: number;
  sessions?: Session[];
}) {
  const { t } = useTranslation("studentAssignments");
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [kind, setKind] = useState("all");
  const [skill, setSkill] = useState("all");
  const [scope, setScope] = useState(focusAssignmentId ? "session" : "all");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const rows = filterClassCoursework(
    focusAssignmentId
      ? tasks.filter((task) => task.id === focusAssignmentId)
      : tasks,
    {
      scope,
      sessionId,
      status,
      kind,
      skill,
      search,
    },
  );
  const slotOrder = new Map(sessions.map((slot, index) => [slot.id, index]));
  if (sessions.length)
    rows.sort(
      (a, b) =>
        (slotOrder.get(a.sessionId ?? 0) ?? Number.MAX_SAFE_INTEGER) -
          (slotOrder.get(b.sessionId ?? 0) ?? Number.MAX_SAFE_INTEGER) ||
        Date.parse(a.deadline) - Date.parse(b.deadline) ||
        a.id - b.id,
    );
  const totalPages = Math.max(1, Math.ceil(rows.length / 20));
  const currentPage = Math.min(page, totalPages);
  const columns: DataTableColumn<Assignment>[] = [
    {
      key: "title",
      label: t("workspaceAssignment"),
      render: (a) => (
        <div className="min-w-0">
          <p className="break-words font-semibold text-ink">{a.title}</p>
          <p className="mt-1 text-xs text-ink-muted">
            {(() => {
              const slot = sessions.find((item) => item.id === a.sessionId);
              return slot
                ? `${t("workspaceSession", { number: slot.classSessionNumber ?? sessions.indexOf(slot) + 1 })} · ${formatDate(slot.sessionDate)} · ${slot.startTime.slice(0, 5)}–${slot.endTime.slice(0, 5)} · `
                : a.sessionTitle
                  ? `${a.sessionTitle} · `
                  : "";
            })()}
            {formatDateTime(a.deadline)}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      label: t("workspaceStatus"),
      render: (a) => (
        <StatusBadge status={a.currentSubmission?.status ?? "NotSubmitted"} />
      ),
    },
    {
      key: "score",
      label: t("workspaceGrade"),
      render: (a) =>
        a.currentSubmission?.status === "Returned" &&
        a.currentSubmission.currentGrade ? (
          <strong className="whitespace-nowrap tabular-nums text-brand-800">
            {a.currentSubmission.currentGrade.score}/{a.maxScore}
          </strong>
        ) : (
          <span className="text-xs text-ink-muted">
            {t("workspaceNotReleased")}
          </span>
        ),
    },
    ...(grades
      ? [
          {
            key: "feedback",
            label: t("workspaceFeedback"),
            render: (a: Assignment) => (
              <p className="max-w-sm whitespace-pre-wrap break-words text-sm text-ink-muted">
                {a.currentSubmission?.status === "Returned"
                  ? a.currentSubmission.currentGrade?.feedback || "—"
                  : "—"}
              </p>
            ),
          },
        ]
      : []),
    {
      key: "actions",
      label: t("workspaceActions"),
      render: (a) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            onSelect
              ? onSelect(a)
              : navigate(
                  grades && a.currentSubmission?.status === "Returned"
                    ? `/student/grades/${a.id}`
                    : `/student/assignments/${a.id}${a.hasInteractiveExercise ? "/exercise" : ""}`,
                )
          }
        >
          {grades && a.currentSubmission?.status === "Returned"
            ? t("workspaceViewGrade")
            : t("workspaceViewAssignment")}
        </Button>
      ),
    },
  ];
  return (
    <div className="min-w-0 space-y-4 p-4 sm:p-5">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {sessionId && (
          <SelectControl
            label={t("classWorkScope")}
            value={scope}
            onChange={(value) => {
              setScope(value);
              setPage(1);
            }}
            className="w-full sm:w-48"
            options={[
              { value: "all", label: t("classAllWork") },
              { value: "session", label: t("classSessionWork") },
            ]}
          />
        )}
        <SelectControl
          label={t("workspaceStatus")}
          value={status}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
          className="w-full sm:w-48"
          options={[
            { value: "all", label: t("workspaceAllStatuses") },
            { value: "overdue", label: t("workspaceOverdue") },
            { value: "pending", label: t("workspaceNotSubmitted") },
            { value: "submitted", label: t("workspaceAwaiting") },
            { value: "graded", label: t("workspaceReturned") },
          ]}
        />
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          aria-label={t("workspaceSearchAssignments")}
          placeholder={t("workspaceSearchAssignments")}
          className="h-10 min-w-0 flex-1 rounded-xl border border-line-dark bg-surface px-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
        />
      </div>
      <details className="border-b border-line pb-3 text-sm text-ink-muted">
        <summary className="cursor-pointer">{t("classMoreFilters")}</summary>
        <div className="mt-3 flex flex-wrap gap-2">
          <SelectControl
            label={t("classWorkType")}
            value={kind}
            onChange={(value) => {
              setKind(value);
              setPage(1);
            }}
            className="w-full sm:w-48"
            options={[
              { value: "all", label: t("classAnyType") },
              { value: "online", label: t("classOnlineWork") },
              { value: "file", label: t("classFileWork") },
            ]}
          />
          <SelectControl
            label={t("skill")}
            value={skill}
            onChange={(value) => {
              setSkill(value);
              setPage(1);
            }}
            className="w-full sm:w-48"
            options={[
              { value: "all", label: t("allSkills") },
              ...Array.from(new Set(tasks.map((a) => a.skillAreaName))).map(
                (name) => ({ value: name, label: studentSkillName(name) }),
              ),
            ]}
          />
        </div>
      </details>
      <DataTable
        rows={rows.slice((currentPage - 1) * 20, currentPage * 20)}
        columns={columns}
        emptyTitle={t("workspaceNoAssignments")}
      />
      <Pagination
        page={currentPage}
        totalPages={totalPages}
        totalCount={rows.length}
        pageSize={20}
        onChange={setPage}
        hideOnSinglePage
      />
    </div>
  );
}
