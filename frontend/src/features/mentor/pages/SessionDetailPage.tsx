import {
  MentorNotice,
  mentorMessage,
  mentorText,
} from "@/features/mentor/i18n";

import { useTranslation } from "@/shared/i18n";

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
  Section,
  StatusBadge,
  Toast,
  type DataTableColumn,
} from "@/components/ui";
import { WorkspacePageHeader } from "@/components/common/WorkspacePageHeader";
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
import type { PagedResponse } from "@/shared/types/api";
import type { MentorFeedback as FeedbackMessage } from "@/features/mentor/i18n";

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
  useTranslation("mentor");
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
      setFeedback({
        tone: "success",
        text: mentorMessage("teachingInformationUpdated"),
      });
      session.reload();
    } catch (error) {
      const value = normalizeApiError(error);
      setFeedback({
        tone: "danger",
        text: value,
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
      setFeedback({
        tone: "success",
        text: mentorMessage("materialAddedToTheSession"),
      });
      attached.reload();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error) });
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
        text: mentorMessage("materialRemovedFromTheSession"),
      });
      attached.reload();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error) });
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
      setFeedback({ tone: "success", text: mentorMessage("sessionCompleted") });
      session.reload();
    } catch (error) {
      const value = normalizeApiError(error);
      setFeedback({
        tone: "danger",
        text: value,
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
      setFeedback({ tone: "danger", text: normalizeApiError(error) });
    }
  };
  const columns: DataTableColumn<Material>[] = [
    { key: "title", label: mentorText("material") },
    { key: "skillAreaName", label: mentorText("skillArea") },
    {
      key: "actions",
      label: mentorText("actions"),
      render: (item) => (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            icon={item.fileType === "Docx" ? Download : ExternalLink}
            onClick={() => openMaterial(item)}
          >
            {item.fileType === "Docx"
              ? mentorText("download")
              : item.fileType === "Link"
                ? mentorText("openLink")
                : mentorText("viewFile")}
          </Button>
          {attachedIds.has(item.id) ? (
            <Button
              size="sm"
              variant="ghost"
              icon={Unlink}
              onClick={() => setDetaching(item)}
            >
              {mentorText("removeFromSession")}{" "}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              icon={Link2}
              disabled={busy}
              onClick={() => attach(item)}
            >
              {mentorText("addToSession")}{" "}
            </Button>
          )}
        </div>
      ),
    },
  ];
  return (
    <div className="space-y-5">
      <WorkspacePageHeader
        title={mentorText("sessionWorkspace")}
        actions={
          selected?.status === "Upcoming" ? (
            <Button
              size="sm"
              icon={CheckCircle2}
              onClick={() => setCompleting(true)}
            >
              {mentorText("completeSession")}
            </Button>
          ) : null
        }
      />
      <Section>
        <Field label={mentorText("session2")}>
          <select
            value={sessionId}
            onChange={(event) => {
              setSessionId(event.target.value);
              setDraft(null);
              setMaterialPage(1);
            }}
          >
            <option value="">{mentorText("selectASession")}</option>
            {pageItems(sessions.data).map((item) => (
              <option key={item.id} value={item.id}>
                {item.sessionDate} · {item.className} · {item.startTime}
              </option>
            ))}
          </select>
        </Field>
        {!sessionId ? (
          <EmptyState title={mentorText("selectASession")} />
        ) : session.loading ? (
          <SkeletonState />
        ) : session.error || !selected ? (
          <ErrorState
            error={
              session.error || new Error(mentorText("sessionIsUnavailable"))
            }
            onRetry={session.reload}
          />
        ) : (
          <>
            <div className="mb-5 flex min-h-[74px] items-center justify-between rounded-xl border border-line bg-surface-muted/50 px-4 py-3">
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
              <Field label={mentorText("meetingLink")}>
                <input
                  type="url"
                  value={form.meetingLink}
                  onChange={(event) =>
                    updateForm({ meetingLink: event.target.value })
                  }
                />
              </Field>
              <Field label={mentorText("recordingLink2")}>
                <input
                  type="url"
                  value={form.recordingLink}
                  onChange={(event) =>
                    updateForm({ recordingLink: event.target.value })
                  }
                />
              </Field>
              <Field label={mentorText("teachingNotes")}>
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
                  {busy
                    ? mentorText("saving")
                    : mentorText("saveTeachingInformation")}
                </Button>
              </div>
            </div>
          </>
        )}
      </Section>
      {selected ? (
        <Section
          title={mentorText("sessionMaterials2")}
          description={mentorText(
            "onlyMaterialsFromYourLibraryForThisClassAreAvailable",
          )}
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
                emptyTitle={mentorText("noMaterialsInYourLibrary")}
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
        title={mentorText("removeMaterialFromSession2")}
        description={mentorText(
          "theMaterialRemainsInYourLibraryAndCanBeReused",
        )}
        confirmLabel={mentorText("removeFromSession")}
        busy={busy}
        onCancel={() => setDetaching(null)}
        onConfirm={detach}
      />
      <ConfirmDialog
        open={completing}
        title={mentorText("completeSession2")}
        description={mentorText("theSessionStatusWillChangeToDone")}
        confirmLabel={mentorText("completeSession")}
        busy={busy}
        onCancel={() => setCompleting(false)}
        onConfirm={complete}
      />
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          <MentorNotice message={feedback.text} />
        </Toast>
      ) : null}
    </div>
  );
}
