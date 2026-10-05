import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Modal } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthContext";
import {
  MaterialLibraryBrowser,
  type LibrarySelection,
} from "@/features/materials/components/MaterialLibraryBrowser";
import { materialsApi } from "@/features/materials/api/materialsApi";
import { normalizeApiError } from "@/shared/api/apiError";

export function MaterialLibraryPicker({
  classId,
  sessionId = null,
  onClose,
  onAttached,
}: {
  classId: number;
  sessionId?: number | null;
  onClose: () => void;
  onAttached: (count: number) => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [shared, setShared] = useState(false);
  const [selection, setSelection] = useState<LibrarySelection>({
    materialIds: [],
    folderIds: [],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const count = selection.folderIds.length + selection.materialIds.length;
  const attach = async () => {
    if (!count || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await materialsApi.attachLibrary({
        classId,
        sessionId,
        shared,
        ...selection,
      });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["class-materials", classId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["class-material-count", classId],
        }),
      ]);
      onAttached(result.added);
    } catch (cause) {
      setError(normalizeApiError(cause).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title={
        sessionId
          ? "Add materials to this session"
          : "Add materials to this class"
      }
      size="lg"
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !count} onClick={() => void attach()}>
            {busy ? "Adding…" : `Add selected${count ? ` (${count})` : ""}`}
          </Button>
        </>
      }
    >
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div className="flex gap-2" aria-label="Library scope">
          {[false, true].map((value) => (
            <Button
              key={String(value)}
              variant={shared === value ? "secondary" : "ghost"}
              aria-pressed={shared === value}
              onClick={() => {
                setShared(value);
                setSelection({ materialIds: [], folderIds: [] });
                setError("");
              }}
            >
              {value ? "Shared library" : "My library"}
            </Button>
          ))}
        </div>
        <p className="text-sm text-ink-muted">
          Select files or folders. Folders include their current contents.
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <MaterialLibraryBrowser
          key={String(shared)}
          shared={shared}
          ownerId={Number(user?.id)}
          selection={selection}
          onSelectionChange={setSelection}
        />
      </fieldset>
    </Modal>
  );
}
