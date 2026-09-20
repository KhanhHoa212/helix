import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CircleDashed,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Button,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  SearchField,
  Section,
  StatusBadge,
  Toast,
} from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import ActionMenu from "@/components/common/ActionMenu";
import StatusFilterTabs from "@/components/common/StatusFilterTabs";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { programsApi } from "@/features/coordinator/api/programsApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { formatDate } from "@/shared/utils/date";
import type {
  Program,
  ProgramInput,
  ProgramListParams,
  ProgramStatus,
} from "@/features/coordinator/types";
import type { FeedbackMessage } from "@/shared/types/api";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { cn } from "@/shared/utils/cn";

// ─── Program avatar helper ────────────────────────────────────────────────────
const AVATAR_PALETTES = [
  { bg: "bg-brand-100", text: "text-brand-800" },
  { bg: "bg-[var(--orange-100)]", text: "text-[var(--orange-700)]" },
  { bg: "bg-[var(--green-100)]", text: "text-[var(--green-700)]" },
  { bg: "bg-[var(--yellow-100)]", text: "text-[var(--yellow-800)]" },
  { bg: "bg-[#f0eaff]", text: "text-[#5b21b6]" },
  { bg: "bg-[#fce7f3]", text: "text-[#9d174d]" },
];

function getProgramInitials(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

function getProgramPalette(id: number) {
  return AVATAR_PALETTES[id % AVATAR_PALETTES.length];
}

// ─── Readiness indicator ──────────────────────────────────────────────────────
function ReadinessIndicator({
  classesCount,
  missingMentor,
  missingSchedule,
}: {
  classesCount: number;
  missingMentor: number;
  missingSchedule: number;
}) {
  const issues = missingMentor + missingSchedule;

  if (classesCount === 0) {
    return (
      <div className="flex flex-col gap-1">
        <span className="inline-flex items-center gap-1.5">
          <CircleDashed size={14} className="shrink-0 text-ink-subtle" />
          <span className="text-[13px] font-semibold text-ink-muted">
            Not started
          </span>
        </span>
        <span className="text-xs text-ink-subtle">No classes to evaluate</span>
      </div>
    );
  }

  if (issues > 0) {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="inline-flex items-center gap-1.5">
          <AlertTriangle
            size={14}
            className="shrink-0 text-[var(--red-700)]"
          />
          <span className="text-[13px] font-semibold text-[var(--red-700)]">
            {issues} {issues === 1 ? "issue" : "issues"}
          </span>
        </span>
        <div className="flex flex-wrap gap-1.5">
          {missingMentor > 0 && (
            <span className="inline-flex items-center rounded-full border border-[var(--red-100)] bg-[var(--red-100)] px-2 py-0.5 text-[11px] font-semibold text-[var(--red-700)]">
              {missingMentor} mentor
            </span>
          )}
          {missingSchedule > 0 && (
            <span className="inline-flex items-center rounded-full border border-[var(--red-100)] bg-[var(--red-100)] px-2 py-0.5 text-[11px] font-semibold text-[var(--red-700)]">
              {missingSchedule} schedule
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <CheckCircle2 size={14} className="shrink-0 text-[var(--green-700)]" />
      <span className="text-[13px] font-semibold text-[var(--green-700)]">
        Ready to operate
      </span>
    </span>
  );
}

// ─── Enrollment meter ─────────────────────────────────────────────────────────
function EnrollmentMeter({
  enrolled,
  capacity,
}: {
  enrolled: number;
  capacity: number;
}) {
  const pct = capacity > 0 ? Math.round((enrolled / capacity) * 100) : 0;
  const isFull = pct >= 90;
  const isEmpty = enrolled === 0;

  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span
          className={cn(
            "text-[13px] font-bold",
            isFull ? "text-[var(--orange-700)]" : "text-ink",
          )}
        >
          {enrolled}
          <span className="font-normal text-ink-subtle">/{capacity}</span>
        </span>
        {capacity > 0 && (
          <span
            className={cn(
              "text-[11px] font-semibold",
              isFull
                ? "text-[var(--orange-700)]"
                : isEmpty
                  ? "text-ink-subtle"
                  : "text-ink-muted",
            )}
          >
            {pct}%
          </span>
        )}
      </div>
      {capacity > 0 ? (
        <div
          className="h-[5px] overflow-hidden rounded-full bg-[#e5eaed]"
          role="progressbar"
          aria-label={`${enrolled} of ${capacity} enrolled`}
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span
            className={cn(
              "block h-full rounded-full transition-all",
              isFull
                ? "bg-[var(--orange-600)]"
                : isEmpty
                  ? "bg-[#d0dce5]"
                  : "bg-brand-600",
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : (
        <span className="text-xs text-ink-subtle">No capacity set</span>
      )}
    </div>
  );
}

// ─── Sessions indicator ───────────────────────────────────────────────────────
function SessionsIndicator({
  upcoming,
  period,
}: {
  upcoming: number;
  period: string;
}) {
  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-1.5">
        <CalendarClock
          size={13}
          className={cn(
            "shrink-0",
            upcoming > 0 ? "text-brand-600" : "text-ink-subtle",
          )}
        />
        <span
          className={cn(
            "text-[13px] font-semibold",
            upcoming > 0 ? "text-ink" : "text-ink-muted",
          )}
        >
          {upcoming > 0
            ? `${upcoming} upcoming`
            : "No upcoming sessions"}
        </span>
      </div>
      <span className="text-xs text-ink-subtle">{period}</span>
    </div>
  );
}

// ─── Form + constants ─────────────────────────────────────────────────────────
interface ProgramForm {
  name: string;
  description: string;
  startDate: string;
  endDate: string;
  hopeSchoolLink: string;
  status: ProgramStatus;
}
const blank: ProgramForm = {
  name: "",
  description: "",
  startDate: "",
  endDate: "",
  hopeSchoolLink: "",
  status: "Draft",
};
const programStatuses = [
  { value: "", label: "All programs" },
  { value: "Draft", label: "Draft" },
  { value: "Active", label: "Active" },
  { value: "Completed", label: "Completed" },
  { value: "Archived", label: "Archived" },
];

export default function ProgramsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  type ProgramFilters = ProgramListParams & {
    search: string;
    status: ProgramStatus | "";
  };
  const filters: ProgramFilters = {
    search: searchParams.get("search") || "",
    status: (searchParams.get("status") as ProgramStatus | null) || "",
    pageNumber: Math.max(1, Number(searchParams.get("page")) || 1),
    pageSize: Math.max(
      1,
      Number(searchParams.get("pageSize")) || DEFAULT_PAGE_SIZE,
    ),
  };
  const setFilters = (updater: (current: ProgramFilters) => ProgramFilters) => {
    const next = updater(filters);
    const params = new URLSearchParams();
    if (next.search) params.set("search", next.search);
    if (next.status) params.set("status", next.status);
    if (next.pageNumber && next.pageNumber > 1)
      params.set("page", String(next.pageNumber));
    if (next.pageSize && next.pageSize !== DEFAULT_PAGE_SIZE)
      params.set("pageSize", String(next.pageSize));
    setSearchParams(params, { replace: true });
  };
  const [editing, setEditing] = useState<Program | "new" | null>(null);
  const [form, setForm] = useState<ProgramForm>(blank);
  const [removing, setRemoving] = useState<Program | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const openForm = useCallback(
    (program?: Program) => {
      setEditing(program ?? "new");
      setForm(
        program
          ? {
              ...blank,
              ...program,
              startDate: program.startDate || "",
              endDate: program.endDate || "",
              hopeSchoolLink: program.hopeSchoolLink || "",
              description: program.description || "",
            }
          : blank,
      );
      setFeedback(null);
    },
    [setEditing, setFeedback, setForm],
  );
  const resource = useApiResource(
    (signal) => programsApi.list(filters, { signal }),
    [filters.search, filters.status, filters.pageNumber, filters.pageSize],
    {
      queryKey: coordinatorQueryKeys.programs.list([
        filters.search,
        filters.status,
        filters.pageNumber,
        filters.pageSize,
      ]),
    },
  );
  const programs = pageItems(resource.data);
  const hasActiveFilters = Boolean(filters.search || filters.status);
  useEffect(() => {
    const editId = Number(searchParams.get("edit"));
    if (!editId) return;
    let active = true;
    void programsApi
      .get(editId)
      .then((detail) => {
        if (!active) return;
        openForm({ ...detail, coursesCount: detail.courses.length });
      })
      .catch((error) => {
        if (active)
          setFeedback({
            tone: "danger",
            text: normalizeApiError(error).message,
          });
      });
    return () => {
      active = false;
    };
  }, [openForm, searchParams]);
  const closeForm = () => {
    setEditing(null);
    const returnTo = searchParams.get("returnTo");
    if (returnTo?.startsWith("/coordinator/")) {
      navigate(returnTo);
      return;
    }
    if (searchParams.has("edit")) {
      const next = new URLSearchParams(searchParams);
      next.delete("edit");
      next.delete("returnTo");
      setSearchParams(next, { replace: true });
    }
  };
  const submit = async () => {
    if (busy || !form.name.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const contextualEdit = searchParams.has("edit");
      const input: ProgramInput = {
        ...form,
        description: form.description || null,
        startDate: form.startDate || null,
        endDate: form.endDate || null,
        hopeSchoolLink: form.hopeSchoolLink || null,
      };
      if (editing !== "new" && editing?.id)
        await programsApi.update(editing.id, input);
      else await programsApi.create(input);
      setEditing(null);
      setFeedback({
        tone: "success",
        text:
          editing !== "new" && editing?.id
            ? "Program updated."
            : "Program created.",
      });
      await queryClient.invalidateQueries({
        queryKey: coordinatorQueryKeys.programs.all,
      });
      const returnTo = searchParams.get("returnTo");
      if (contextualEdit && returnTo?.startsWith("/coordinator/"))
        navigate(returnTo);
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!removing || busy) return;
    setBusy(true);
    try {
      await programsApi.delete(removing.id);
      setRemoving(null);
      setFeedback({ tone: "success", text: "Program archived." });
      await queryClient.invalidateQueries({
        queryKey: coordinatorQueryKeys.programs.all,
      });
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageHeader
        eyebrow="Coordinator"
        title="Programs"
        description="Find programs, review their delivery readiness, and continue into the academic structure."
        actions={
          <Button icon={Plus} onClick={() => openForm()}>
            Create program
          </Button>
        }
      />
      <Section>
        <StatusFilterTabs
          items={programStatuses.map((item) => ({
            ...item,
            count:
              item.value === filters.status && !resource.refreshing
                ? resource.data?.totalCount
                : undefined,
          }))}
          value={filters.status}
          disabled={resource.loading}
          onChange={(status) =>
            setFilters((current) => ({
              ...current,
              status: status as ProgramStatus | "",
              pageNumber: 1,
            }))
          }
        />
        <div className="mb-[18px] flex items-center border-b border-line px-1 py-4 max-sm:[&>*]:w-full">
          <SearchField
            value={filters.search}
            onChange={(search) =>
              setFilters((current) => ({
                ...current,
                search,
                pageNumber: 1,
              }))
            }
            placeholder="Search programs…"
          />
        </div>
        {resource.loading ? (
          <SkeletonState />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : (
          <>
            <div className="overflow-hidden rounded-xl border border-line bg-white">
              {!programs.length ? (
                <EmptyState
                  title={
                    hasActiveFilters
                      ? "No programs match these filters"
                      : "No programs yet"
                  }
                  description={
                    hasActiveFilters
                      ? "Clear the current filters or try a different search term."
                      : "Create the first program to begin building the academic structure."
                  }
                  action={
                    hasActiveFilters ? (
                      <Button
                        className="mt-3"
                        variant="secondary"
                        onClick={() =>
                          setFilters((current) => ({
                            ...current,
                            search: "",
                            status: "",
                            pageNumber: 1,
                          }))
                        }
                      >
                        Clear filters
                      </Button>
                    ) : (
                      <Button
                        className="mt-3"
                        icon={Plus}
                        onClick={() => openForm()}
                      >
                        Create program
                      </Button>
                    )
                  }
                />
              ) : (
                /* Column header — desktop only */
                <div
                  className="hidden grid-cols-[56px_minmax(260px,2fr)_minmax(160px,.8fr)_minmax(190px,.85fr)_minmax(200px,.9fr)_44px] items-center gap-5 border-b border-line bg-surface-muted/60 px-5 py-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle xl:grid"
                  aria-hidden="true"
                >
                  <span />
                  <span>Program</span>
                  <span>Enrollment</span>
                  <span>Schedule</span>
                  <span>Readiness</span>
                  <span />
                </div>
              )}

              {programs.map((program) => {
                const palette = getProgramPalette(program.id);
                const initials = getProgramInitials(program.name);

                let period = "Dates not set";
                if (program.startDate && program.endDate)
                  period = `${formatDate(program.startDate)} – ${formatDate(program.endDate)}`;
                else if (program.startDate)
                  period = `From ${formatDate(program.startDate)}`;
                else if (program.endDate)
                  period = `Until ${formatDate(program.endDate)}`;

                return (
                  <article
                    key={program.id}
                    className={cn(
                      "group grid gap-4 border-b border-line bg-white px-5 py-4 transition-colors last:border-b-0 hover:bg-brand-50/40",
                      "xl:grid-cols-[56px_minmax(260px,2fr)_minmax(160px,.8fr)_minmax(190px,.85fr)_minmax(200px,.9fr)_44px] xl:items-center",
                    )}
                  >
                    {/* Avatar — desktop */}
                    <div className="hidden xl:flex xl:items-center xl:justify-center">
                      <div
                        className={cn(
                          "grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[13px] font-extrabold",
                          palette.bg,
                          palette.text,
                        )}
                        aria-hidden="true"
                      >
                        {initials}
                      </div>
                    </div>

                    {/* Program identity */}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        {/* Avatar — mobile */}
                        <div
                          className={cn(
                            "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[11px] font-extrabold xl:hidden",
                            palette.bg,
                            palette.text,
                          )}
                          aria-hidden="true"
                        >
                          {initials}
                        </div>
                        <Link
                          className="truncate text-[15px] font-bold text-ink hover:text-brand-700 hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                          to={coordinatorRoutes.program(program.id)}
                        >
                          {program.name}
                        </Link>
                        <StatusBadge status={program.status} />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-subtle">
                        <span>
                          {program.coursesCount}{" "}
                          {program.coursesCount === 1 ? "course" : "courses"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {program.classesCount}{" "}
                          {program.classesCount === 1 ? "class" : "classes"}
                        </span>
                        {program.description ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="line-clamp-1 max-w-[260px]">
                              {program.description}
                            </span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    {/* Enrollment */}
                    <div className="grid gap-0.5">
                      <span className="mb-1 text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle xl:sr-only">
                        Enrollment
                      </span>
                      <EnrollmentMeter
                        enrolled={program.activeEnrollmentsCount}
                        capacity={program.totalCapacity}
                      />
                    </div>

                    {/* Schedule / Delivery */}
                    <div>
                      <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle xl:sr-only">
                        Schedule
                      </span>
                      <SessionsIndicator
                        upcoming={program.upcomingSessionsCount}
                        period={period}
                      />
                    </div>

                    {/* Readiness */}
                    <div>
                      <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle xl:sr-only">
                        Readiness
                      </span>
                      <ReadinessIndicator
                        classesCount={program.classesCount}
                        missingMentor={program.classesMissingMentorCount}
                        missingSchedule={program.classesMissingScheduleCount}
                      />
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-end xl:justify-center">
                      {program.status === "Archived" ? (
                        <span className="text-xs text-ink-subtle xl:sr-only">
                          —
                        </span>
                      ) : (
                        <ActionMenu
                          label={`Actions for ${program.name}`}
                          items={[
                            {
                              label: "Edit program",
                              icon: Pencil,
                              onSelect: () => openForm(program),
                            },
                            {
                              label: "Archive program",
                              icon: Trash2,
                              tone: "danger",
                              onSelect: () => setRemoving(program),
                            },
                          ]}
                        />
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
            <Pagination
              page={filters.pageNumber}
              totalPages={pageCount(resource.data)}
              totalCount={resource.data?.totalCount}
              pageSize={filters.pageSize}
              hideOnSinglePage
              onChange={(pageNumber) =>
                setFilters((current) => ({ ...current, pageNumber }))
              }
              onPageSizeChange={(pageSize) =>
                setFilters((current) => ({
                  ...current,
                  pageSize,
                  pageNumber: 1,
                }))
              }
            />
          </>
        )}
      </Section>
      <Modal
        open={editing !== null}
        onClose={busy ? undefined : closeForm}
        title={
          editing !== "new" && editing?.id ? "Edit program" : "Create program"
        }
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={closeForm}>
              Cancel
            </Button>
            <Button disabled={busy || !form.name.trim()} onClick={submit}>
              {busy ? "Saving…" : "Save program"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
          <Field label="Program name" required>
            <input
              value={form.name}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
            />
          </Field>
          {editing !== "new" && editing?.id ? (
            <Field label="Status">
              <select
                value={form.status}
                onChange={(event) =>
                  setForm({
                    ...form,
                    status: event.target.value as ProgramStatus,
                  })
                }
              >
                {["Draft", "Active", "Completed"].map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </Field>
          ) : null}
          <Field label="Start date">
            <input
              type="date"
              value={form.startDate}
              onChange={(event) =>
                setForm({ ...form, startDate: event.target.value })
              }
            />
          </Field>
          <Field label="End date">
            <input
              type="date"
              value={form.endDate}
              onChange={(event) =>
                setForm({ ...form, endDate: event.target.value })
              }
            />
          </Field>
          <Field label="School reference">
            <input
              value={form.hopeSchoolLink}
              onChange={(event) =>
                setForm({ ...form, hopeSchoolLink: event.target.value })
              }
            />
          </Field>
          <Field label="Description">
            <textarea
              rows={4}
              value={form.description}
              onChange={(event) =>
                setForm({ ...form, description: event.target.value })
              }
            />
          </Field>
        </div>
      </Modal>
      <ConfirmDialog
        open={Boolean(removing)}
        title="Archive program?"
        description="The program will no longer be active. Existing records are retained."
        confirmLabel="Archive program"
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={remove}
      />
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </>
  );
}
