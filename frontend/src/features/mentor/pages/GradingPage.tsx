import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Assignment } from "@/features/assignments/types";
import { CheckCheck, History, Save } from "lucide-react";
import {
  Button,
  DataTable,
  Field,
  Modal,
  PageHeader,
  Section,
  StatusBadge,
  Toast,
  type DataTableColumn,
} from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { submissionsApi } from "@/features/submissions/api/submissionsApi";
import { gradesApi } from "@/features/grades/api/gradesApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { Submission } from "@/features/submissions/types";
import type { Grade } from "@/features/grades/types";
import type { FeedbackMessage, PagedResponse } from "@/shared/types/api";

export default function GradingPage() {
  const [searchParams] = useSearchParams();
  const queryAssignmentId = searchParams.get("assignmentId") || "";

  const [selectedAssignmentId, setSelectedAssignmentId] = useState<
    string | null
  >(null);
  const assignmentId = selectedAssignmentId ?? queryAssignmentId;
  const [assignmentPage, setAssignmentPage] = useState(1);
  const [assignmentSearch, setAssignmentSearch] = useState("");

  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selected, setSelected] = useState<Submission | null>(null);
  const [form, setForm] = useState({
    score: "",
    feedback: "",
    changeReason: "",
  });
  const [returning, setReturning] = useState<Submission | null>(null);
  const [historyFor, setHistoryFor] = useState<Submission | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<FeedbackMessage | null>(null);
  const assignments = useApiResource(
    (signal) =>
      assignmentsApi.list(
        { pageNumber: assignmentPage, pageSize: 20, search: assignmentSearch },
        { signal },
      ),
    [assignmentPage, assignmentSearch],
  );

  const selectedAssignmentFromList = pageItems(assignments.data).find(
    (a) => String(a.id) === assignmentId,
  );

  const singleAssignment = useApiResource(
    (signal) =>
      assignmentId && !selectedAssignmentFromList
        ? assignmentsApi.list(
            { assignmentId: Number(assignmentId), pageSize: 1 },
            { signal },
          )
        : Promise.resolve(null),
    [assignmentId, Boolean(selectedAssignmentFromList)],
  );

  const selectedAssignment: Assignment | undefined =
    selectedAssignmentFromList ??
    singleAssignment.data?.items?.[0] ??
    undefined;
  const submissions = useApiResource(
    (signal) =>
      assignmentId
        ? submissionsApi.list(
            { assignmentId: Number(assignmentId), pageNumber, pageSize },
            { signal },
          )
        : Promise.resolve<PagedResponse<Submission>>({
            items: [],
            pageNumber: 1,
            pageSize,
            totalCount: 0,
            totalPages: 1,
          }),
    [assignmentId, pageNumber, pageSize],
  );
  const history = useApiResource(
    (signal) =>
      historyFor
        ? gradesApi.history(historyFor.id, { signal })
        : Promise.resolve([]),
    [historyFor?.id],
  );
  if (assignments.data && assignmentPage > pageCount(assignments.data))
    setAssignmentPage(pageCount(assignments.data));
  if (submissions.data && pageNumber > pageCount(submissions.data))
    setPageNumber(pageCount(submissions.data));
  const openGrade = (submission: Submission) => {
    setSelected(submission);
    setForm({
      score:
        submission.currentGrade?.score !== undefined
          ? String(submission.currentGrade.score)
          : "",
      feedback: submission.currentGrade?.feedback || "",
      changeReason: "",
    });
    setNotice(null);
  };
  const save = async () => {
    if (!selected || busy || form.score === "" || !form.feedback.trim()) return;
    setBusy(true);
    try {
      await gradesApi.grade(selected.id, {
        score: Number(form.score),
        feedback: form.feedback.trim(),
        changeReason: selected.currentGrade
          ? form.changeReason.trim() || null
          : null,
        expectedSubmissionUpdatedAt: selected.updatedAt,
      });
      setSelected(null);
      setNotice({
        tone: "success",
        text: selected.currentGrade ? "Grade corrected." : "Submission graded.",
      });
      submissions.reload();
    } catch (error) {
      const value = normalizeApiError(error);
      setNotice({
        tone: "danger",
        text: value.message,
      });
    } finally {
      setBusy(false);
    }
  };
  const returnResult = async () => {
    if (!returning || busy) return;
    setBusy(true);
    try {
      await gradesApi.returnResult(returning.id, returning.updatedAt);
      setReturning(null);
      setNotice({ tone: "success", text: "Result returned to the student." });
      submissions.reload();
    } catch (error) {
      const value = normalizeApiError(error);
      setNotice({
        tone: "danger",
        text: value.message,
      });
    } finally {
      setBusy(false);
    }
  };
  const columns: DataTableColumn<Submission>[] = [
    { key: "studentName", label: "Student" },
    { key: "attemptNumber", label: "Attempt" },
    {
      key: "submittedAt",
      label: "Submitted",
      render: (row) =>
        row.submittedAt
          ? new Date(row.submittedAt).toLocaleString()
          : "Not submitted",
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status || "Unknown"} />,
    },
    {
      key: "score",
      label: "Score",
      render: (row) =>
        row.currentGrade
          ? `${row.currentGrade.score}/${selectedAssignment?.maxScore ?? "—"}`
          : "Not graded",
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" icon={Save} onClick={() => openGrade(row)}>
            {row.currentGrade ? "Correct grade" : "Grade"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={History}
            onClick={() => setHistoryFor(row)}
          >
            History
          </Button>
          {row.status === "Graded" ? (
            <Button
              size="sm"
              variant="secondary"
              icon={CheckCheck}
              onClick={() => setReturning(row)}
            >
              Return result
            </Button>
          ) : null}
        </div>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="MENTOR"
        title="Grading"
        description="Review submissions, grade work, correct grades with reasons, and return results."
      />
      <Section>
        <Field label="Search assignments">
          <input
            value={assignmentSearch}
            maxLength={200}
            onChange={(e) => {
              setAssignmentSearch(e.target.value);
              setAssignmentPage(1);
            }}
          />
        </Field>
        {assignments.error && (
          <ErrorState error={assignments.error} onRetry={assignments.reload} />
        )}
        <Field label="Assignment">
          <select
            value={assignmentId}
            onChange={(event) => {
              setSelectedAssignmentId(event.target.value);
              setPageNumber(1);
            }}
          >
            <option value="">Select an assignment</option>
            {selectedAssignment &&
              !pageItems(assignments.data).some(
                (item) => item.id === selectedAssignment.id,
              ) && (
                <option value={selectedAssignment.id}>
                  {selectedAssignment.className} · {selectedAssignment.title}
                </option>
              )}
            {pageItems(assignments.data).map((item) => (
              <option key={item.id} value={item.id}>
                {item.className} · {item.title}
              </option>
            ))}
          </select>
        </Field>
        <Pagination
          disabled={assignments.loading || Boolean(assignments.error)}
          page={assignmentPage}
          totalPages={pageCount(assignments.data)}
          totalCount={assignments.data?.totalCount}
          pageSize={20}
          onChange={setAssignmentPage}
        />
        {!assignmentId ? (
          <EmptyState title="Select an assignment" />
        ) : submissions.loading ? (
          <SkeletonState />
        ) : submissions.error ? (
          <ErrorState error={submissions.error} onRetry={submissions.reload} />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={pageItems(submissions.data)}
              emptyTitle="No submissions yet"
            />
            <Pagination
              page={pageNumber}
              totalPages={pageCount(submissions.data)}
              totalCount={submissions.data?.totalCount}
              pageSize={pageSize}
              onChange={setPageNumber}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                setPageNumber(1);
              }}
            />
          </>
        )}
      </Section>
      <Modal
        open={Boolean(selected)}
        onClose={busy ? undefined : () => setSelected(null)}
        title={selected?.currentGrade ? "Correct grade" : "Grade submission"}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setSelected(null)}
            >
              Cancel
            </Button>
            <Button
              icon={Save}
              disabled={
                busy ||
                form.score === "" ||
                !form.feedback.trim() ||
                Boolean(selected?.currentGrade && !form.changeReason.trim())
              }
              onClick={save}
            >
              {busy ? "Saving…" : "Save grade"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
          {selected?.exerciseSuggestedScore != null && (
            <div className="col-span-full space-y-3 rounded-xl border border-line bg-surface-muted p-4">
              <p className="text-sm">
                <strong>
                  Suggested auto-graded score: {selected.exerciseSuggestedScore}
                </strong>
                . Excludes essay scores. The teacher reviews and enters the
                official grade; it is not released automatically.
              </p>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap font-sans text-sm">
                {selected.textResponse}
              </pre>
              <Link
                className="text-brand-700 underline"
                target="_blank"
                rel="noopener noreferrer"
                to={`/mentor/assignments/${selected.assignmentId}/exercise`}
              >
                Open the exercise to review context, images and answer keys
              </Link>
            </div>
          )}
          <Field label="Score" required>
            <input
              type="number"
              min="0"
              max={selectedAssignment?.maxScore}
              step="0.01"
              value={form.score}
              onChange={(event) =>
                setForm({ ...form, score: event.target.value })
              }
            />
          </Field>
          <Field label="Feedback" required>
            <textarea
              rows={5}
              value={form.feedback}
              onChange={(event) =>
                setForm({ ...form, feedback: event.target.value })
              }
            />
          </Field>
          {selected?.currentGrade ? (
            <Field label="Correction reason" required>
              <textarea
                value={form.changeReason}
                onChange={(event) =>
                  setForm({ ...form, changeReason: event.target.value })
                }
              />
            </Field>
          ) : null}
        </div>
      </Modal>
      <Modal
        open={Boolean(historyFor)}
        onClose={() => setHistoryFor(null)}
        title="Grade history"
        footer={
          <Button variant="secondary" onClick={() => setHistoryFor(null)}>
            Close
          </Button>
        }
      >
        {history.loading ? (
          <SkeletonState />
        ) : history.error ? (
          <ErrorState error={history.error} onRetry={history.reload} />
        ) : !(history.data || []).length ? (
          <EmptyState title="No grade history" />
        ) : (
          <div className="grid gap-2">
            {(history.data ?? []).map((item: Grade) => (
              <article key={item.id}>
                <strong>
                  {item.score} points {item.isCurrent ? "· Current" : ""}
                </strong>
                <p>{item.feedback}</p>
                {item.changeReason ? (
                  <small>Reason: {item.changeReason}</small>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </Modal>
      <ConfirmDialog
        open={Boolean(returning)}
        title="Return result?"
        description="The student will be able to view the grade and feedback."
        confirmLabel="Return result"
        busy={busy}
        onCancel={() => setReturning(null)}
        onConfirm={returnResult}
      />
      {notice ? (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Toast>
      ) : null}
    </>
  );
}
