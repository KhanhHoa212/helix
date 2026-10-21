import { useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Link2,
  Unlink,
} from "lucide-react";
import { useParams } from "react-router-dom";
import {
  Button,
  DataTable,
  Field,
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
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { normalizeApiError } from "@/shared/api/apiError";
import type { Material } from "@/features/materials/types";
import type { FeedbackMessage, PagedResponse } from "@/shared/types/api";

interface TeachingForm {
  meetingLink: string;
  recordingLink: string;
  notes: string;
}

interface TeachingDraft {
  sessionId: number;
  values: TeachingForm;
}

export default function SessionDetailPage() {
  const params = useParams();
  const [sessionId, setSessionId] = useState(params.sessionId || "");
  const [draft, setDraft] = useState<TeachingDraft | null>(null);
  const [detaching, setDetaching] = useState<Material | null>(null);
  const [completing, setCompleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [materialPage, setMaterialPage] = useState(1);
  const [materialPageSize, setMaterialPageSize] = useState(DEFAULT_PAGE_SIZE);
  const sessions = useApiResource(
    (signal) => sessionsApi.list({ pageNumber: 1, pageSize: 100 }, { signal }),
    [],
  );
  const session = useApiResource(
    (signal) =>
      sessionId
        ? sessionsApi.get(Number(sessionId), { signal })
        : Promise.resolve(null),
    [sessionId],
  );
  const selected = session.data;
  const form =
    draft && draft.sessionId === selected?.id
      ? draft.values
      : {
          meetingLink: selected?.meetingLink || "",
          recordingLink: selected?.recordingLink || "",
          notes: selected?.notes || "",
        };
  const updateForm = (changes: Partial<TeachingForm>) => {
    if (!selected) return;
    setDraft({
      sessionId: selected.id,
      values: { ...form, ...changes },
    });
  };
  const library = useApiResource(
    (signal) =>
      selected
        ? materialsApi.list(
            selected.classId,
            { pageNumber: materialPage, pageSize: materialPageSize },
            { signal },
          )
        : Promise.resolve<PagedResponse<Material>>({
            items: [],
            pageNumber: 1,
            pageSize: materialPageSize,
            totalCount: 0,
            totalPages: 1,
          }),
    [selected?.classId, materialPage, materialPageSize],
  );
  const attached = useApiResource(
    (signal) =>
      sessionId
        ? sessionsApi.materials(Number(sessionId), { signal })
        : Promise.resolve([]),
    [sessionId],
  );
  const attachedIds = new Set(
    (attached.data || []).map((item) => item.material.id),
  );
  const save = async () => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      await sessionsApi.updateTeachingDetails(selected.id, {
        ...form,
        meetingLink: form.meetingLink || null,
        recordingLink: form.recordingLink || null,
        notes: form.notes || null,
        expectedUpdatedAt: selected.updatedAt,
      });
      setFeedback({ tone: "success", text: "Teaching information updated." });
      session.reload();
    } catch (error) {
      const value = normalizeApiError(error);
      setFeedback({
        tone: "danger",
        text: value.message,
      });
    } finally {
      setBusy(false);
    }
  };
  const attach = async (material: Material) => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      await sessionsApi.attachMaterial(selected.id, material.id);
      setFeedback({ tone: "success", text: "Material added to the session." });
      attached.reload();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const detach = async () => {
    if (!selected || !detaching || busy) return;
    setBusy(true);
    try {
      await sessionsApi.detachMaterial(selected.id, detaching.id);
      setDetaching(null);
      setFeedback({
        tone: "success",
        text: "Material removed from the session.",
      });
      attached.reload();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const complete = async () => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      await sessionsApi.complete(selected.id, selected.updatedAt);
      setCompleting(false);
      setFeedback({ tone: "success", text: "Session completed." });
      session.reload();
    } catch (error) {
      const value = normalizeApiError(error);
      setFeedback({
        tone: "danger",
        text: value.message,
      });
    } finally {
      setBusy(false);
    }
  };
  const openMaterial = async (material: Material) => {
    try {
      if (material.fileType === "Docx")
        await downloadMaterial(
          (await materialsApi.download(material.id)).url,
          materialDownloadName(material.title, material.fileType),
        );
      else
        await openMaterialPreview(
          async () => (await materialsApi.access(material.id)).url,
          material.fileType,
        );
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    }
  };
  const columns: DataTableColumn<Material>[] = [
    { key: "title", label: "Material" },
    { key: "skillAreaName", label: "Skill area" },
    {
      key: "actions",
      label: "Actions",
      render: (item) => (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            icon={item.fileType === "Docx" ? Download : ExternalLink}
            onClick={() => openMaterial(item)}
          >
            {item.fileType === "Docx"
              ? "Download"
              : item.fileType === "Link"
                ? "Open link"
                : "View file"}
          </Button>
          {attachedIds.has(item.id) ? (
            <Button
              size="sm"
              variant="ghost"
              icon={Unlink}
              onClick={() => setDetaching(item)}
            >
              Remove from session
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              icon={Link2}
              disabled={busy}
              onClick={() => attach(item)}
            >
              Add to session
            </Button>
          )}
        </div>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="MENTOR"
        title="Session workspace"
        description="Update teaching details, manage session materials, and complete the session."
        actions={
          selected?.status === "Upcoming" ? (
            <Button icon={CheckCircle2} onClick={() => setCompleting(true)}>
              Complete session
            </Button>
          ) : null
        }
      />
      <Section>
        <Field label="Session">
          <select
            value={sessionId}
            onChange={(event) => {
              setSessionId(event.target.value);
              setDraft(null);
              setMaterialPage(1);
            }}
          >
            <option value="">Select a session</option>
            {pageItems(sessions.data).map((item) => (
              <option key={item.id} value={item.id}>
                {item.sessionDate} · {item.className} · {item.startTime}
              </option>
            ))}
          </select>
        </Field>
        {!sessionId ? (
          <EmptyState title="Select a session" />
        ) : session.loading ? (
          <SkeletonState />
        ) : session.error || !selected ? (
          <ErrorState
            error={session.error || new Error("Session is unavailable.")}
            onRetry={session.reload}
          />
        ) : (
          <>
            <div className="mb-5 flex min-h-[74px] items-center justify-between border border-line bg-white px-[18px] py-[13px]">
              <div className="grid gap-1">
                <strong className="text-ink">{selected.className}</strong>
                <small className="text-ink-subtle">
                  {selected.sessionDate} · {selected.startTime} –{" "}
                  {selected.endTime}
                </small>
              </div>
              <StatusBadge status={selected.status || "Unknown"} />
            </div>
            <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
              <Field label="Meeting link">
                <input
                  type="url"
                  value={form.meetingLink}
                  onChange={(event) =>
                    updateForm({ meetingLink: event.target.value })
                  }
                />
              </Field>
              <Field label="Recording link">
                <input
                  type="url"
                  value={form.recordingLink}
                  onChange={(event) =>
                    updateForm({ recordingLink: event.target.value })
                  }
                />
              </Field>
              <Field label="Teaching notes">
                <textarea
                  rows={4}
                  value={form.notes}
                  onChange={(event) =>
                    updateForm({ notes: event.target.value })
                  }
                />
              </Field>
              <div className="col-span-full mt-5 flex items-center justify-end gap-[9px] max-md:col-auto">
                <Button disabled={busy} onClick={save}>
                  {busy ? "Saving…" : "Save teaching information"}
                </Button>
              </div>
            </div>
          </>
        )}
      </Section>
      {selected ? (
        <Section
          title="Session materials"
          description="Only materials from your library for this class are available."
        >
          {library.loading || attached.loading ? (
            <SkeletonState />
          ) : library.error || attached.error ? (
            <ErrorState
              error={library.error || attached.error}
              onRetry={() => {
                library.reload();
                attached.reload();
              }}
            />
          ) : (
            <>
              <DataTable
                columns={columns}
                rows={pageItems(library.data)}
                emptyTitle="No materials in your library"
              />
              <Pagination
                page={materialPage}
                totalPages={pageCount(library.data)}
                totalCount={library.data?.totalCount}
                pageSize={materialPageSize}
                onChange={setMaterialPage}
                onPageSizeChange={(newSize) => {
                  setMaterialPageSize(newSize);
                  setMaterialPage(1);
                }}
              />
            </>
          )}
        </Section>
      ) : null}
      <ConfirmDialog
        open={Boolean(detaching)}
        title="Remove material from session?"
        description="The material remains in your library and can be reused."
        confirmLabel="Remove from session"
        busy={busy}
        onCancel={() => setDetaching(null)}
        onConfirm={detach}
      />
      <ConfirmDialog
        open={completing}
        title="Complete session?"
        description="The session status will change to Done."
        confirmLabel="Complete session"
        busy={busy}
        onCancel={() => setCompleting(false)}
        onConfirm={complete}
      />
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </>
  );
}
