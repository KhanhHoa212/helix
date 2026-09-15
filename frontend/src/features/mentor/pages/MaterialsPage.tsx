import { useState } from "react";
import { ExternalLink, Trash2, UploadCloud } from "lucide-react";
import {
  Button,
  DataTable,
  Field,
  InlineNotice,
  Modal,
  PageHeader,
  Section,
  StatusBadge,
  Toast,
  UploadZone,
  type DataTableColumn,
} from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { normalizeApiError } from "@/shared/api/apiError";
import { useAuth } from "@/features/auth/AuthContext";
import type {
  FileType,
  Material,
  MaterialLevel,
  MaterialUploadInput,
} from "@/features/materials/types";
import type { FeedbackMessage, PagedResponse } from "@/shared/types/api";

interface MaterialForm {
  title: string;
  description: string;
  skillAreaId: string;
  level: MaterialLevel;
  file: File | null;
}
const blank: MaterialForm = {
  title: "",
  description: "",
  skillAreaId: "",
  level: "All",
  file: null,
};
const fileType = (file: File | null): FileType | null =>
  file?.name.toLowerCase().endsWith(".pdf")
    ? "Pdf"
    : file?.name.toLowerCase().endsWith(".docx")
      ? "Docx"
      : null;
export default function MaterialsPage() {
  const { user } = useAuth();
  const mentorId = user?.id;
  const classes = useApiResource(
    (signal) =>
      classesApi.list({ mentorId, pageNumber: 1, pageSize: 100 }, { signal }),
    [mentorId],
  );
  const skills = useApiResource(
    (signal) => lookupsApi.skillAreas({ signal }),
    [],
  );
  const [classId, setClassId] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<MaterialForm>(blank);
  const [progress, setProgress] = useState(0);
  const [removing, setRemoving] = useState<Material | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const resource = useApiResource(
    (signal) =>
      classId
        ? materialsApi.list(
            Number(classId),
            { pageNumber, pageSize },
            { signal },
          )
        : Promise.resolve<PagedResponse<Material>>({
            items: [],
            pageNumber: 1,
            pageSize,
            totalCount: 0,
            totalPages: 1,
          }),
    [classId, pageNumber, pageSize],
  );
  const upload = async () => {
    const type = fileType(form.file);
    if (busy || !classId || !form.title.trim() || !form.skillAreaId || !type)
      return;
    setBusy(true);
    setFeedback(null);
    try {
      const input: MaterialUploadInput = {
        ...form,
        classId: Number(classId),
        skillAreaId: Number(form.skillAreaId),
        fileType: type,
      };
      await materialsApi.upload(input, (event) =>
        setProgress(
          event.total ? Math.round((event.loaded * 100) / event.total) : 0,
        ),
      );
      setOpen(false);
      setForm(blank);
      setFeedback({ tone: "success", text: "Material uploaded." });
      resource.reload();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
      setProgress(0);
    }
  };
  const remove = async () => {
    if (!removing || busy) return;
    setBusy(true);
    try {
      await materialsApi.delete(removing.id);
      setRemoving(null);
      setFeedback({ tone: "success", text: "Material deleted." });
      resource.reload();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const access = async (item: Material) => {
    try {
      const result = await materialsApi.access(item.id);
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    }
  };
  const columns: DataTableColumn<Material>[] = [
    {
      key: "title",
      label: "Material",
      render: (row) => (
        <div className="grid gap-1 [&>small]:text-[11px] [&>small]:text-ink-subtle [&>strong]:text-[13px] [&>strong]:text-ink">
          <strong>{row.title}</strong>
          <small>{row.description || "No description"}</small>
        </div>
      ),
    },
    { key: "skillAreaName", label: "Skill area" },
    {
      key: "level",
      label: "Level",
      render: (row) => <StatusBadge status={row.level || "Unknown"} />,
    },
    { key: "fileType", label: "Type" },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            icon={ExternalLink}
            onClick={() => access(row)}
          >
            Open
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={Trash2}
            onClick={() => setRemoving(row)}
          >
            Delete
          </Button>
        </div>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="MENTOR"
        title="Material library"
        description="Materials are private to the mentor who uploaded them and can be reused in assigned classes."
        actions={
          <Button
            icon={UploadCloud}
            disabled={!classId}
            onClick={() => setOpen(true)}
          >
            Upload material
          </Button>
        }
      />
      <Section>
        <Field label="Class">
          <select
            value={classId}
            onChange={(event) => {
              setClassId(event.target.value);
              setPageNumber(1);
            }}
          >
            <option value="">Select one of your classes</option>
            {pageItems(classes.data).map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        {!classId ? (
          <EmptyState
            title="Select a class"
            description="Choose a class to view your reusable materials."
          />
        ) : resource.loading ? (
          <SkeletonState />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={pageItems(resource.data)}
              emptyTitle="No materials yet"
              emptyText="Upload a material to begin your private library."
            />
            <Pagination
              page={pageNumber}
              totalPages={pageCount(resource.data)}
              totalCount={resource.data?.totalCount}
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
        open={open}
        onClose={busy ? undefined : () => setOpen(false)}
        title="Upload material"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={
                busy ||
                !form.title.trim() ||
                !form.skillAreaId ||
                !fileType(form.file)
              }
              onClick={upload}
            >
              {busy ? `Uploading ${progress}%` : "Upload material"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
          <Field label="Title" required>
            <input
              value={form.title}
              onChange={(event) =>
                setForm({ ...form, title: event.target.value })
              }
            />
          </Field>
          <Field label="Skill area" required>
            <select
              value={form.skillAreaId}
              onChange={(event) =>
                setForm({ ...form, skillAreaId: event.target.value })
              }
            >
              <option value="">Select a skill area</option>
              {(skills.data || []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Level">
            <select
              value={form.level}
              onChange={(event) =>
                setForm({
                  ...form,
                  level: event.target.value as MaterialLevel,
                })
              }
            >
              {["All", "Beginner", "Elementary", "Intermediate"].map(
                (level) => (
                  <option key={level}>{level}</option>
                ),
              )}
            </select>
          </Field>
          <Field label="Description">
            <textarea
              value={form.description}
              onChange={(event) =>
                setForm({ ...form, description: event.target.value })
              }
            />
          </Field>
          <div className="col-span-full max-md:col-auto">
            <UploadZone
              accept=".pdf,.docx"
              maxSizeMb={10}
              onChange={(file) => setForm({ ...form, file })}
            />
            {form.file && !fileType(form.file) ? (
              <InlineNotice tone="danger" title="Unsupported file">
                Choose a PDF or DOCX file.
              </InlineNotice>
            ) : null}
          </div>
        </div>
      </Modal>
      <ConfirmDialog
        open={Boolean(removing)}
        title="Delete material?"
        description="This permanently deletes the material according to server rules and may remove it from connected sessions."
        confirmLabel="Delete material"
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
