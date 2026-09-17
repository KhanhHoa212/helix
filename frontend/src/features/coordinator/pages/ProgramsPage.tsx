import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Button,
  DataTable,
  Field,
  Modal,
  PageHeader,
  SearchField,
  Section,
  StatusBadge,
  Toast,
  filterControlClassName,
  type DataTableColumn,
} from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { programsApi } from "@/features/coordinator/api/programsApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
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
  const columns: DataTableColumn<Program>[] = [
    {
      key: "name",
      label: "Program",
      render: (row) => (
        <div className="grid gap-1 [&>small]:text-[11px] [&>small]:text-ink-subtle [&>strong]:text-[13px] [&>strong]:text-ink">
          <strong>
            <Link
              className="hover:text-brand-700 hover:underline"
              to={coordinatorRoutes.program(row.id)}
            >
              {row.name}
            </Link>
          </strong>
          <small>{row.description || "No description"}</small>
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status || "Unknown"} />,
    },
    { key: "coursesCount", label: "Courses" },
    {
      key: "startDate",
      label: "Start date",
      render: (row) => row.startDate || "Not set",
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          {row.status !== "Archived" ? (
            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => openForm(row)}>
              Edit
            </Button>
          ) : null}
          {row.status !== "Archived" ? (
            <Button
              size="sm"
              variant="ghost"
              icon={Trash2}
              onClick={() => setRemoving(row)}
            >
              Archive
            </Button>
          ) : null}
        </div>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="COORDINATOR"
        title="Programs"
        description="Manage the Program → Course → Class structure using live data."
        actions={
          <Button icon={Plus} onClick={() => openForm()}>
            Create program
          </Button>
        }
      />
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
            <DataTable
              columns={columns}
              rows={pageItems(resource.data)}
              emptyTitle="No programs found"
            />
            <Pagination
              page={filters.pageNumber}
              totalPages={pageCount(resource.data)}
              totalCount={resource.data?.totalCount}
              pageSize={filters.pageSize}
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
