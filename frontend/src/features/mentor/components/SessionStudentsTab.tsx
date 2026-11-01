import {
  MentorNotice,
  mentorMessage,
  mentorStatus,
  mentorText,
} from "@/features/mentor/i18n";

import { useTranslation } from "@/shared/i18n";

import React, { useEffect, useRef, useState } from "react";
import { Users } from "lucide-react";
import {
  Button,
  Field,
  Modal,
  Toast,
  fieldControlClassName,
} from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import {
  useApiResource,
  pageItems,
  pageCount,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import type { Attendance, AttendanceStatus } from "@/features/attendance/types";
import type { MentorFeedback as FeedbackMessage } from "@/features/mentor/i18n";
import { useQueryClient } from "@tanstack/react-query";
import { ClassAttendanceSummary } from "./ClassAttendanceSummary";

interface SessionStudentsTabProps {
  sessionId: number;
  classId: number;
  isSessionMentor: boolean;
}

export const SessionStudentsTab: React.FC<SessionStudentsTabProps> = ({
  sessionId,
  classId,
  isSessionMentor,
}) => {
  useTranslation("mentor");
  const queryClient = useQueryClient();
  const [overview, setOverview] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [busyStudentId, setBusyStudentId] = useState<number | null>(null);
  const saving = useRef(false);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [expiredUntil, setExpiredUntil] = useState<string | null>(null);
  const [noteRecord, setNoteRecord] = useState<Attendance | null>(null);
  const [noteText, setNoteText] = useState("");
  const [noteConflict, setNoteConflict] = useState(false);

  const resource = useApiResource(
    (signal) =>
      attendanceApi.list(sessionId, { pageNumber, pageSize }, { signal }),
    [sessionId, pageNumber, pageSize],
  );

  const records: Attendance[] = pageItems(resource.data);
  const latestNoteRecord = records.find(
    (record) => record.studentId === noteRecord?.studentId,
  );
  const firstRecord = records[0];
  const editableUntil = firstRecord?.editableUntil;
  const editableFrom = firstRecord?.editableFrom;
  const serverNow = firstRecord?.serverNow;
  const expired =
    !!firstRecord?.editableUntil &&
    (expiredUntil === firstRecord.editableUntil ||
      Date.parse(firstRecord.serverNow ?? "") >=
        Date.parse(firstRecord.editableUntil));
  const reloadRef = useRef(resource.reload);
  useEffect(() => {
    const starts = Date.parse(editableFrom ?? "");
    const now = Date.parse(serverNow ?? "");
    const remaining = starts - now;
    if (
      !Number.isFinite(remaining) ||
      remaining <= 0 ||
      remaining > 2_147_483_647
    )
      return;
    const timer = window.setTimeout(() => reloadRef.current(), remaining);
    return () => window.clearTimeout(timer);
  }, [editableFrom, serverNow]);
  useEffect(() => {
    reloadRef.current = resource.reload;
  }, [resource.reload]);
  useEffect(() => {
    const until = Date.parse(editableUntil ?? "");
    const now = Date.parse(serverNow ?? "");
    if (!Number.isFinite(until) || !Number.isFinite(now)) return;
    const remaining = until - now;
    if (remaining <= 0 || remaining > 2_147_483_647) return;
    const timer = window.setTimeout(
      () => {
        setExpiredUntil(editableUntil ?? null);
        reloadRef.current();
      },
      Math.max(0, remaining),
    );
    return () => window.clearTimeout(timer);
  }, [editableUntil, serverNow]);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") reloadRef.current();
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const handleUpdateStatus = async (
    record: Attendance,
    newStatus: "Present" | "Absent",
    note = record.note,
    editingNote = false,
  ) => {
    if (
      !isSessionMentor ||
      record.isLocked ||
      expired ||
      saving.current ||
      (!editingNote && record.isRecorded && record.status === newStatus)
    )
      return;
    saving.current = true;
    setBusyStudentId(record.studentId);
    setFeedback(null);
    try {
      const updated = await attendanceApi.update(sessionId, record.studentId, {
        status: newStatus,
        note,
        expectedUpdatedAt: record.updatedAt,
      });
      const loadedPage = resource.data;
      if (loadedPage)
        resource.setData((current) => ({
          ...(current ?? loadedPage),
          items: (current ?? loadedPage).items.map((row) =>
            row.studentId === updated.studentId ? updated : row,
          ),
        }));
      setFeedback({
        tone: "success",
        text: mentorMessage("attendanceSavedForStudent", {
          name: record.studentName,
        }),
      });
      resource.reload();
      void queryClient.invalidateQueries({ queryKey: ["attendance-summary"] });
      if (editingNote) setNoteRecord(null);
    } catch (err) {
      const error = normalizeApiError(err);
      setFeedback({ tone: "danger", text: error });
      if (error.status === 409) {
        if (editingNote) setNoteConflict(true);
        resource.reload();
      }
    } finally {
      saving.current = false;
      setBusyStudentId(null);
    }
  };

  const statusColors: Record<
    AttendanceStatus,
    { bg: string; text: string; border: string }
  > = {
    Present: {
      bg: "bg-emerald-50",
      text: "text-emerald-700",
      border: "border-emerald-200",
    },
    Late: {
      bg: "bg-amber-50",
      text: "text-amber-700",
      border: "border-amber-200",
    },
    Absent: {
      bg: "bg-rose-50",
      text: "text-rose-700",
      border: "border-rose-200",
    },
    Excused: {
      bg: "bg-blue-50",
      text: "text-blue-700",
      border: "border-blue-200",
    },
  };

  const presentCount = records.filter((r) => r.status === "Present").length;
  const absentCount = records.filter(
    (r) => r.isRecorded && r.status === "Absent",
  ).length;

  return (
    <div className="space-y-4">
      <div
        className="flex flex-wrap gap-2"
        aria-label={mentorText("attendanceView")}
      >
        <Button
          variant="secondary"
          className={
            !overview ? "bg-brand-700 text-white hover:bg-brand-800" : ""
          }
          aria-pressed={!overview}
          disabled={busyStudentId !== null}
          onClick={() => setOverview(false)}
        >
          {mentorText("thisSession")}{" "}
        </Button>
        <Button
          variant="secondary"
          className={
            overview ? "bg-brand-700 text-white hover:bg-brand-800" : ""
          }
          aria-pressed={overview}
          disabled={busyStudentId !== null}
          onClick={() => setOverview(true)}
        >
          {mentorText("studentOverview")}{" "}
        </Button>
      </div>
      {overview ? (
        <ClassAttendanceSummary key={classId} classId={classId} />
      ) : (
        <>
          {feedback && (
            <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
              <MentorNotice message={feedback.text} />
            </Toast>
          )}

          <div className="bg-white p-4 rounded-lg border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {mentorText("classRosterAttendance")}{" "}
              </h3>
              <p className="text-xs text-slate-500">
                {resource.data?.totalCount ?? 0}{" "}
                {mentorText("enrolledStudentsCountsOnThisPage")}{" "}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                {presentCount} {mentorText("present")}{" "}
              </span>
              <span className="px-2.5 py-1 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
                {absentCount} {mentorText("absent")}{" "}
              </span>
            </div>
          </div>

          {resource.loading ? (
            <SkeletonState />
          ) : resource.error ? (
            <ErrorState error={resource.error} onRetry={resource.reload} />
          ) : records.length === 0 ? (
            <div className="bg-white rounded-lg border border-dashed border-slate-300 p-8 text-center">
              <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">
                {mentorText("noStudentsEnrolledYet")}{" "}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {mentorText("studentsEnrolledInThisClassWillAppearHere")}{" "}
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto shadow-sm">
              <table className="block w-full text-left text-xs sm:table sm:min-w-[640px]">
                <thead className="hidden bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-xs sm:table-header-group">
                  <tr>
                    <th className="sticky left-0 z-10 w-28 bg-slate-50 px-3 py-3">
                      {mentorText("studentName")}{" "}
                    </th>
                    <th className="px-4 py-3">{mentorText("currentStatus")}</th>
                    <th className="px-4 py-3 text-right">
                      {mentorText("attendanceAction")}
                    </th>
                  </tr>
                </thead>
                <tbody className="block divide-y divide-slate-100 sm:table-row-group">
                  {records.map((record) => {
                    const isBusy = busyStudentId === record.studentId;
                    return (
                      <tr
                        key={record.studentId}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 p-4 sm:table-row sm:p-0"
                      >
                        <td className="min-w-0 bg-white font-semibold text-slate-900 sm:sticky sm:left-0 sm:z-10 sm:w-28 sm:px-3 sm:py-3">
                          <div className="break-words sm:w-24">
                            {record.studentName}
                          </div>
                          {record.note && (
                            <p className="mt-1 whitespace-pre-wrap break-words text-xs font-normal text-slate-600 sm:w-24">
                              {record.note}
                            </p>
                          )}
                        </td>
                        <td className="sm:px-4 sm:py-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                              record.isRecorded
                                ? `${statusColors[record.status].bg} ${statusColors[record.status].text} ${statusColors[record.status].border}`
                                : "bg-slate-50 text-slate-600 border-slate-200"
                            }`}
                          >
                            {record.isRecorded
                              ? mentorStatus(record.status, true)
                              : mentorText("notRecorded")}
                          </span>
                        </td>
                        <td className="col-span-2 sm:px-4 sm:py-3 sm:text-right">
                          {isSessionMentor && !record.isLocked && !expired ? (
                            <div className="inline-flex items-center gap-2 sm:justify-end">
                              {(["Present", "Absent"] as const).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={
                                    busyStudentId !== null ||
                                    resource.refreshing ||
                                    (record.isRecorded && record.status === st)
                                  }
                                  aria-label={mentorText(
                                    "markStudentAttendance",
                                    {
                                      name: record.studentName,
                                      status: mentorStatus(st, true),
                                    },
                                  )}
                                  aria-pressed={
                                    record.isRecorded && record.status === st
                                  }
                                  aria-busy={isBusy}
                                  onClick={() => handleUpdateStatus(record, st)}
                                  className={`min-h-10 px-3 py-2 rounded text-sm font-medium transition-colors border ${
                                    record.isRecorded && record.status === st
                                      ? "bg-slate-900 text-white border-slate-900"
                                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                                  } disabled:opacity-50`}
                                >
                                  {mentorStatus(st, true)}
                                </button>
                              ))}
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={
                                  !record.isRecorded ||
                                  (record.status !== "Present" &&
                                    record.status !== "Absent") ||
                                  busyStudentId !== null ||
                                  resource.refreshing
                                }
                                title={
                                  !record.isRecorded
                                    ? mentorText(
                                        "recordAttendanceBeforeAddingANote",
                                      )
                                    : undefined
                                }
                                onClick={() => {
                                  setNoteRecord(record);
                                  setNoteText(record.note ?? "");
                                  setNoteConflict(false);
                                }}
                              >
                                {mentorText("note")}{" "}
                              </Button>
                            </div>
                          ) : (
                            <span className="text-slate-600 text-xs">
                              {Date.parse(record.serverNow ?? "") <
                              Date.parse(record.editableFrom ?? "")
                                ? mentorText("opensAtSessionStart")
                                : record.isLocked || expired
                                  ? mentorText("attendanceLocked")
                                  : mentorText("readOnly")}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {resource.data && !resource.error && (
            <Pagination
              page={pageNumber}
              totalPages={pageCount(resource.data)}
              totalCount={resource.data.totalCount}
              pageSize={pageSize}
              onChange={setPageNumber}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPageNumber(1);
              }}
            />
          )}
          {noteRecord && (
            <Modal
              open
              title={mentorText("studentNote", {
                name: noteRecord.studentName,
              })}
              onClose={() => {
                if (!saving.current) setNoteRecord(null);
              }}
              footer={
                <>
                  <Button
                    variant="secondary"
                    disabled={busyStudentId !== null}
                    onClick={() => setNoteRecord(null)}
                  >
                    {mentorText("cancel")}{" "}
                  </Button>
                  <Button
                    disabled={
                      busyStudentId !== null ||
                      resource.refreshing ||
                      !!resource.error ||
                      expired ||
                      noteRecord.isLocked ||
                      latestNoteRecord?.isLocked ||
                      !noteRecord.isRecorded ||
                      (noteRecord.status !== "Present" &&
                        noteRecord.status !== "Absent") ||
                      noteConflict ||
                      noteText.length > 255
                    }
                    onClick={() => {
                      if (
                        noteRecord.status !== "Present" &&
                        noteRecord.status !== "Absent"
                      )
                        return;
                      void handleUpdateStatus(
                        noteRecord,
                        noteRecord.status,
                        noteText,
                        true,
                      );
                    }}
                  >
                    {mentorText("saveNote")}{" "}
                  </Button>
                </>
              }
            >
              <p className="mb-3 text-sm text-ink-muted" aria-live="polite">
                {mentorText("currentStatus")}:{" "}
                {mentorStatus(noteRecord.status, true)}
                {(noteRecord.isLocked ||
                  latestNoteRecord?.isLocked ||
                  expired) &&
                  ` · ${mentorText("attendanceLocked")}`}
              </p>
              <Field label={mentorText("noteOptional")}>
                <textarea
                  className={fieldControlClassName}
                  maxLength={255}
                  value={noteText}
                  disabled={busyStudentId !== null}
                  onChange={(event) => setNoteText(event.target.value)}
                />
              </Field>
              {noteConflict && (
                <div className="mt-3 space-y-3">
                  <p role="alert">
                    {mentorText("attendanceNoteConflictReview")}
                  </p>
                  <Button
                    variant="secondary"
                    disabled={
                      busyStudentId !== null ||
                      resource.refreshing ||
                      !!resource.error ||
                      !latestNoteRecord?.isRecorded
                    }
                    onClick={() => {
                      if (!latestNoteRecord?.isRecorded) return;
                      setNoteRecord(latestNoteRecord);
                      setNoteConflict(false);
                      setFeedback(null);
                    }}
                  >
                    {mentorText("reviewLatestAttendance")}
                  </Button>
                </div>
              )}
              {resource.error && (
                <div className="mt-3">
                  <ErrorState
                    error={resource.error}
                    onRetry={resource.reload}
                  />
                </div>
              )}
            </Modal>
          )}
        </>
      )}
    </div>
  );
};
