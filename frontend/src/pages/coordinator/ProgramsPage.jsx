import React, { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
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
} from "../../components/UI";
import ConfirmDialog from "../../components/ConfirmDialog";
import Pagination from "../../components/Pagination";
import { ErrorState, SkeletonState } from "../../components/AsyncStates";
import { programsApi } from "../../features/coordinator/api/programsApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "../../shared/hooks/useApiResource";
import { normalizeApiError } from "../../shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "../../shared/constants/pagination";

const blank = {
  name: "",
  description: "",
  startDate: "",
  endDate: "",
  hopeSchoolLink: "",
  status: "Draft",
};
export default function ProgramsPage() {
  const [filters, setFilters] = useState({
    search: "",
    status: "",
    pageNumber: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blank);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const resource = useApiResource(
    (signal) => programsApi.list(filters, { signal }),
    [filters.search, filters.status, filters.pageNumber, filters.pageSize],
  );
  const openForm = (program = null) => {
    setEditing(program || {});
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
  const submit = async () => {
    if (busy || !form.name.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const input = {
        ...form,
        description: form.description || null,
        startDate: form.startDate || null,
        endDate: form.endDate || null,
        hopeSchoolLink: form.hopeSchoolLink || null,
      };
      if (editing?.id) await programsApi.update(editing.id, input);
      else await programsApi.create(input);
      setEditing(null);
      setFeedback({
        tone: "success",
        text: editing?.id ? "Program updated." : "Program created.",
      });
      resource.reload();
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
      resource.reload();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const columns = [
    {
      key: "name",
      label: "Program",
      render: (row) => (
        <div className="cell-primary">
          <strong>{row.name}</strong>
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
        <div className="inline-actions">
          <Button
            size="sm"
            variant="ghost"
            icon={Pencil}
            onClick={() => openForm(row)}
          >
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={Trash2}
            onClick={() => setRemoving(row)}
          >
            Archive
          </Button>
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
        <div className="toolbar">
          <SearchField
            value={filters.search}
            onChange={(search) =>
              setFilters((current) => ({ ...current, search, pageNumber: 1 }))
            }
            placeholder="Search programs…"
          />
          <select
            aria-label="Filter by status"
            value={filters.status}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                status: event.target.value,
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
        open={Boolean(editing)}
        onClose={busy ? undefined : () => setEditing(null)}
        title={editing?.id ? "Edit program" : "Create program"}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setEditing(null)}
            >
              Cancel
            </Button>
            <Button disabled={busy || !form.name.trim()} onClick={submit}>
              {busy ? "Saving…" : "Save program"}
            </Button>
          </>
        }
      >
        <div className="form-grid">
          <Field label="Program name" required>
            <input
              value={form.name}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
            />
          </Field>
          {editing?.id ? (
            <Field label="Status">
              <select
                value={form.status}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value })
                }
              >
                {["Draft", "Active", "Completed", "Archived"].map((status) => (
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
              rows="4"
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
