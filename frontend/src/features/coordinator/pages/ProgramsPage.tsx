import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Button,
  Field,
  Modal,
  PageHeader,
  SearchField,
  Section,
  StatusBadge,
  Toast,
  filterControlClassName,
} from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import ActionMenu from "@/components/common/ActionMenu";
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
    pageSize: Math.max(1, Number(searchParams.get("pageSize")) || DEFAULT_PAGE_SIZE),
  };
  const setFilters = (updater: (current: ProgramFilters) => ProgramFilters) => {
    const next = updater(filters);
    const params = new URLSearchParams();
    if (next.search) params.set("search", next.search);
    if (next.status) params.set("status", next.status);
    if (next.pageNumber && next.pageNumber > 1) params.set("page", String(next.pageNumber));
    if (next.pageSize && next.pageSize !== DEFAULT_PAGE_SIZE) params.set("pageSize", String(next.pageSize));
    setSearchParams(params, { replace: true });
  };
  const [editing, setEditing] = useState<Program | "new" | null>(null);
  const [form, setForm] = useState<ProgramForm>(blank);
  const [removing, setRemoving] = useState<Program | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const resource = useApiResource(
    (signal) => programsApi.list(filters, { signal }),
    [filters.search, filters.status, filters.pageNumber, filters.pageSize],
    { queryKey: coordinatorQueryKeys.programs.list([filters.search, filters.status, filters.pageNumber, filters.pageSize]) },
  );
  useEffect(() => {
    const editId = Number(searchParams.get("edit"));
    if (!editId) return;
    let active = true;
    void programsApi.get(editId).then((detail) => {
      if (!active) return;
      openForm({ ...detail, coursesCount: detail.courses.length });
    }).catch((error) => {
      if (active) setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    });
    return () => { active = false; };
    // The URL opens one contextual edit action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  const openForm = (program?: Program) => {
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
  };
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
      await queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.programs.all });
      const returnTo = searchParams.get("returnTo");
      if (contextualEdit && returnTo?.startsWith("/coordinator/")) navigate(returnTo);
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
      await queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.programs.all });
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="-mx-5 -mt-6 mb-8 border-b border-line bg-white sm:-mx-8 sm:-mt-8 px-5 py-8 sm:px-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-ink">Programs</h1>
            <p className="mt-1.5 text-sm font-medium text-ink-muted">
              Manage the Program → Course → Class structure using live data.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button icon={Plus} onClick={() => openForm()}>
              Create program
            </Button>
          </div>
        </div>
      </div>
      <Section>
        <div className="mb-[18px] flex flex-wrap items-center gap-2.5 max-sm:[&>*]:w-full">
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
          <select
            className={filterControlClassName}
            aria-label="Filter by status"
            value={filters.status}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                status: event.target.value as ProgramStatus | "",
                pageNumber: 1,
              }))
            }
          >
            <option value="">All statuses</option>
            {["Draft", "Active", "Completed", "Archived"].map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </div>
        {resource.loading ? (
          <SkeletonState />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : (
          <>
            <div className="grid gap-4">
              {!pageItems(resource.data).length ? (
                <div className="rounded-lg border border-dashed border-line p-8 text-center text-sm text-ink-muted">
                No programs found matching the filters.
              </div>
            ) : null}
            {pageItems(resource.data).map((program) => {
              let period = "Not set";
              if (program.startDate && program.endDate) period = `${formatDate(program.startDate)} – ${formatDate(program.endDate)}`;
              else if (program.startDate) period = `From ${formatDate(program.startDate)}`;
              else if (program.endDate) period = `Until ${formatDate(program.endDate)}`;

              return (
                <div
                  key={program.id}
                  className="group relative flex flex-col gap-4 rounded-xl border border-line bg-white p-5 shadow-xs transition-shadow hover:shadow-sm sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-brand-200 bg-brand-50 text-brand-700">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M4 19.5v-15A2.5 2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                      </svg>
                    </div>
                    <div className="grid min-w-0 gap-1.5">
                      <div className="flex flex-wrap items-center gap-3">
                        <Link
                          className="truncate text-base font-extrabold text-ink hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 before:absolute before:inset-0"
                          to={coordinatorRoutes.program(program.id)}
                        >
                          {program.name}
                        </Link>
                        <StatusBadge status={program.status} />
                      </div>
                      {program.description ? (
                        <p className="line-clamp-2 text-sm text-ink-muted">{program.description}</p>
                      ) : null}
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] font-medium text-ink-subtle">
                        <span className="flex items-center gap-1.5 rounded-full bg-surface-muted px-2.5 py-0.5">
                          {program.coursesCount} {program.coursesCount === 1 ? "course" : "courses"}
                        </span>
                        <span>Delivery: {period}</span>
                      </div>
                    </div>
                  </div>
                  <div className="relative z-10 flex shrink-0 items-center gap-3 max-sm:w-full max-sm:justify-end sm:mt-1">
                    {program.status === "Archived" ? (
                      <span className="text-[13px] font-semibold text-ink-subtle">Archived</span>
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
                </div>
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
            <Button
              variant="secondary"
              disabled={busy}
              onClick={closeForm}
            >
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
