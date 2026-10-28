import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Paperclip,
  Sparkles,
} from "lucide-react";
import { Button, StatusBadge } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import {
  useApiResource,
  pageItems,
  pageCount,
} from "@/shared/hooks/useApiResource";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { normalizeApiError } from "@/shared/api/apiError";

export default function SessionWorkspacePage() {
  const params = useParams();
  return (
    <SessionWorkspace
      key={`${params.classId}:${params.sessionId}`}
      rawClassId={params.classId}
      rawSessionId={params.sessionId}
    />
  );
}

function SessionWorkspace({
  rawClassId,
  rawSessionId,
}: {
  rawClassId?: string;
  rawSessionId?: string;
}) {
  const navigate = useNavigate();
  const classId = Number(rawClassId),
    sessionId = Number(rawSessionId);
  const valid = [rawClassId, rawSessionId].every(
    (value) =>
      /^\d+$/.test(value || "") &&
      Number.isSafeInteger(Number(value)) &&
      Number(value) > 0,
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  const session = useApiResource(
    (signal) => sessionsApi.get(sessionId, { signal }),
    [sessionId],
    { enabled: valid },
  );
  const correctClass = session.data?.classId === classId;
  const assignments = useApiResource(
    (signal) =>
      assignmentsApi.list(
        { classId, sessionId, pageNumber: page, pageSize },
        { signal },
      ),
    [classId, sessionId, page, pageSize],
    { enabled: valid && correctClass && !session.error },
  );
  const materials = useApiResource(
    (signal) => sessionsApi.materials(sessionId, { signal }),
    [sessionId],
    { enabled: valid && correctClass && !session.error },
  );
  const [openingMaterial, setOpeningMaterial] = useState(false);
  const [materialError, setMaterialError] = useState("");

  return (
    <div className="flex min-h-[calc(100dvh-170px)] min-w-0 flex-col gap-5">
      <Link
        to={
          session.data
            ? `/student/timetable?week=${session.data.sessionDate}`
            : "/student/timetable"
        }
        className="inline-flex min-h-9 items-center gap-2 self-start text-sm font-medium text-brand-800 hover:underline"
      >
        <ArrowLeft aria-hidden="true" size={16} />
        Back to timetable
      </Link>
      {!valid ? (
        <EmptyState
          title="Invalid session"
          description="Choose a slot from your timetable."
        />
      ) : session.error ? (
        <ErrorState error={session.error} onRetry={session.reload} />
      ) : session.loading ? (
        <SkeletonState />
      ) : !correctClass ? (
        <EmptyState
          title="Session not found in this class"
          description="Choose the correct class and slot from your timetable."
        />
      ) : (
        session.data && (
          <>
            <header className="space-y-3 border-b border-line pb-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-ink-muted">
                    {session.data.className}
                  </p>
                  <h1 className="mt-1 break-words text-xl font-bold text-ink [overflow-wrap:anywhere]">
                    {session.data.title || "Learning session"}
                  </h1>
                </div>
                <StatusBadge status={session.data.status} />
              </div>
              <div className="grid gap-2 text-sm text-ink-muted sm:flex sm:flex-wrap sm:gap-x-5">
                <span className="inline-flex items-center gap-2">
                  <Calendar size={16} aria-hidden="true" />
                  {formatDate(session.data.sessionDate)}
                </span>
                <span className="inline-flex items-center gap-2">
                  <Clock size={16} aria-hidden="true" />
                  {session.data.startTime.slice(0, 5)}–
                  {session.data.endTime.slice(0, 5)}
                </span>
                <span>Mentor: {session.data.mentorName}</span>
              </div>
            </header>

            {/* Slot Materials Section */}
            <section aria-label="Slot materials" className="space-y-3">
              <div className="flex items-center gap-2 border-b border-line pb-2">
                <Paperclip size={18} className="text-brand-700" />
                <h2 className="text-base font-semibold text-ink">
                  Lesson Materials & Handouts ({(materials.data || []).length})
                </h2>
              </div>
              {materials.loading ? (
                <SkeletonState />
              ) : materials.error ? (
                <ErrorState error={materials.error} onRetry={materials.reload} />
              ) : !(materials.data || []).length ? (
                <p className="text-xs text-ink-muted italic">
                  No reference slides or documents attached to this slot.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {materials.data?.map((item) => (
                    <div
                      key={item.material.id}
                      className="flex flex-col justify-between gap-3 p-3.5 rounded-xl border border-line bg-white shadow-2xs hover:border-brand-300 transition"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <FileText size={18} className="text-brand-700 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-ink truncate" title={item.material.title}>
                            {item.material.title}
                          </p>
                          <span className="text-[11px] text-ink-subtle">
                            {item.material.fileType}
                            {item.material.fileSize
                              ? ` · ${Math.round(item.material.fileSize / 1024)} KB`
                              : ""}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-line/60">
                        {item.material.fileType !== "Docx" && (
                          <Button
                            size="sm"
                            variant="light"
                            icon={item.material.fileType === "Link" ? ExternalLink : Eye}
                            disabled={openingMaterial}
                            onClick={async () => {
                              setOpeningMaterial(true);
                              try {
                                await openMaterialPreview(
                                  async () => (await materialsApi.access(item.material.id)).url,
                                  item.material.fileType,
                                );
                              } catch (err) {
                                setMaterialError(normalizeApiError(err).message);
                              } finally {
                                setOpeningMaterial(false);
                              }
                            }}
                            className="h-7 px-2 text-xs text-brand-700"
                          >
                            {item.material.fileType === "Link" ? "Open link" : "View"}
                          </Button>
                        )}
                        {item.material.fileType !== "Link" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={Download}
                            disabled={openingMaterial}
                            onClick={async () => {
                              setOpeningMaterial(true);
                              try {
                                const res = await materialsApi.download(item.material.id);
                                if (!res?.url) throw new Error("File download link is unavailable.");
                                await downloadMaterial(
                                  res.url,
                                  materialDownloadName(item.material.title, item.material.fileType),
                                );
                              } catch (err) {
                                setMaterialError(normalizeApiError(err).message);
                              } finally {
                                setOpeningMaterial(false);
                              }
                            }}
                            className="h-7 px-2 text-xs text-slate-600 hover:text-brand-700"
                          >
                            Download
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {materialError && (
                <p role="alert" className="text-xs text-rose-600">
                  {materialError}
                </p>
              )}
            </section>

            <section aria-label="Slot assignments" className="flex-1 space-y-4">
              <h2 className="text-base font-semibold text-ink">
                Assignments & tests
              </h2>
              {assignments.loading ? (
                <SkeletonState />
              ) : assignments.error ? (
                <ErrorState
                  error={assignments.error}
                  onRetry={assignments.reload}
                />
              ) : !pageItems(assignments.data).length ? (
                <EmptyState
                  title="No assignments in this slot"
                  description="Published work for this session will appear here."
                />
              ) : (
                <ul className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {pageItems(assignments.data).map((item) => (
                    <li
                      key={item.id}
                      className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-white p-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-medium text-ink-muted">
                          {item.hasInteractiveExercise
                            ? "Online test"
                            : "File submission"}
                        </span>
                        <StatusBadge
                          status={item.currentSubmission?.status || item.status}
                        />
                      </div>
                      <h3 className="break-words text-base font-semibold text-ink [overflow-wrap:anywhere]">
                        {item.title}
                      </h3>
                      <p className="text-sm text-ink-muted">
                        Due {formatDateTime(item.deadline)} · {item.maxScore}{" "}
                        points
                      </p>
                      <div className="mt-auto flex justify-end border-t border-line pt-3">
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={ArrowRight}
                          onClick={() =>
                            navigate(
                              `/student/assignments/${item.id}${item.hasInteractiveExercise ? "/exercise" : ""}?sessionId=${sessionId}&classId=${classId}`,
                            )
                          }
                        >
                          {item.currentSubmission &&
                          item.currentSubmission.status !== "NotSubmitted"
                            ? "View submission"
                            : item.hasInteractiveExercise
                              ? "Open test"
                              : "Open assignment"}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {!assignments.error && (
              <Pagination
                page={page}
                totalPages={pageCount(assignments.data)}
                totalCount={assignments.data?.totalCount}
                pageSize={pageSize}
                onChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
              />
            )}
          </>
        )
      )}
    </div>
  );
}
