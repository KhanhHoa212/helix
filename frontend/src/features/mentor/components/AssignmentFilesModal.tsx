import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Modal, UploadZone } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import type {
  Assignment,
  AssignmentAttachment,
} from "@/features/assignments/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { canPreviewFile } from "@/shared/utils/filePreview";
import { downloadFile } from "@/shared/utils/downloadFile";

export default function AssignmentFilesModal({
  assignment,
  onClose,
}: {
  assignment: Assignment;
  onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [removing, setRemoving] = useState<AssignmentAttachment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uploadKey, setUploadKey] = useState(0);
  const lock = useRef(false);
  const editable = assignment.status === "Draft";
  const files = useQuery({
    queryKey: ["assignment-files", assignment.id],
    queryFn: ({ signal }) =>
      assignmentsApi.attachments(assignment.id, { signal }),
  });
  async function mutate(remove?: AssignmentAttachment) {
    if (lock.current || !editable || (!remove && !file)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (remove)
        await assignmentsApi.deleteAttachment(assignment.id, remove.id);
      else await assignmentsApi.addAttachment(assignment.id, file!);
      setRemoving(null);
      setFile(null);
      setUploadKey((key) => key + 1);
      await files.refetch();
    } catch (failure) {
      setError(normalizeApiError(failure).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      title="Assignment attachments"
      onClose={busy || removing ? undefined : onClose}
      footer={
        <Button
          variant="secondary"
          disabled={busy || Boolean(removing)}
          onClick={onClose}
        >
          Close
        </Button>
      }
    >
      <p className="mb-4 break-words font-semibold">{assignment.title}</p>
      {error && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {editable ? (
        <div className="mb-4 space-y-3">
          <UploadZone
            key={uploadKey}
            disabled={busy}
            maxSizeMb={10}
            onChange={setFile}
          />
          <Button
            disabled={busy || !file}
            isLoading={busy}
            onClick={() => void mutate()}
          >
            Upload attachment
          </Button>
        </div>
      ) : (
        <p className="mb-4 text-sm text-ink-muted">
          Published attachments are read-only.
        </p>
      )}
      {files.isPending ? (
        <LoadingState label="Loading attachments…" />
      ) : files.isError ? (
        <ErrorState
          error={normalizeApiError(files.error)}
          onRetry={() => void files.refetch()}
        />
      ) : (
        <ul className="space-y-2">
          {files.data?.length ? (
            files.data.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3"
              >
                <span className="min-w-0 flex-1 break-words text-sm [overflow-wrap:anywhere]">
                  {item.fileName}
                </span>
                <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:shrink-0">
                  {canPreviewFile(item.fileName) && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={async () => {
                        const preview = window.open("about:blank", "_blank");
                        if (preview) preview.opener = null;
                        try {
                          const url = await assignmentsApi.attachmentAccess(
                            assignment.id,
                            item.id,
                          );
                          if (!preview)
                            throw new Error(
                              "Allow pop-ups to open the attachment.",
                            );
                          preview.location.replace(url);
                        } catch (failure) {
                          preview?.close();
                          setError(normalizeApiError(failure).message);
                        }
                      }}
                    >
                      View file
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={async () => {
                      if (lock.current) return;
                      lock.current = true;
                      setBusy(true);
                      setError("");
                      try {
                        await downloadFile(
                          await assignmentsApi.attachmentDownload(
                            assignment.id,
                            item.id,
                          ),
                          item.fileName,
                        );
                      } catch (failure) {
                        setError(normalizeApiError(failure).message);
                      } finally {
                        lock.current = false;
                        setBusy(false);
                      }
                    }}
                  >
                    Download
                  </Button>
                  {editable && (
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      onClick={() => setRemoving(item)}
                    >
                      Delete
                    </Button>
                  )}
                </div>
              </li>
            ))
          ) : (
            <li className="text-sm text-ink-muted">No attachments yet.</li>
          )}
        </ul>
      )}
      <ConfirmDialog
        open={Boolean(removing)}
        title="Delete attachment?"
        description={`Permanently remove ${removing?.fileName ?? "this attachment"} from the assignment?`}
        confirmLabel="Delete attachment"
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={() => void mutate(removing ?? undefined)}
      />
    </Modal>
  );
}
