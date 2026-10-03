import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Field, Modal } from "@/components/ui";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import type {
  Program,
  ProgramDetail,
  ProgramInput,
  ProgramStatus,
} from "@/features/coordinator/types";
import { normalizeApiError } from "@/shared/api/apiError";

type ProgramEditorSource = Pick<
  Program | ProgramDetail,
  | "id"
  | "name"
  | "description"
  | "startDate"
  | "endDate"
  | "hopeSchoolLink"
  | "status"
>;

interface ProgramEditorDialogProps {
  open: boolean;
  program?: ProgramEditorSource | null;
  onClose: () => void;
  onSaved?: (program: Program) => void;
}

interface ProgramFormState {
  name: string;
  description: string;
  startDate: string;
  endDate: string;
  hopeSchoolLink: string;
  status: ProgramStatus;
}

const blankProgram: ProgramFormState = {
  name: "",
  description: "",
  startDate: "",
  endDate: "",
  hopeSchoolLink: "",
  status: "Draft",
};

export default function ProgramEditorDialog(props: ProgramEditorDialogProps) {
  if (!props.open) return null;
  return (
    <ProgramEditorDialogContent
      key={props.program?.id ?? "new-program"}
      {...props}
    />
  );
}

function ProgramEditorDialogContent({
  open,
  program,
  onClose,
  onSaved,
}: ProgramEditorDialogProps) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ProgramFormState>(() =>
    program
      ? {
          name: program.name,
          description: program.description || "",
          startDate: program.startDate || "",
          endDate: program.endDate || "",
          hopeSchoolLink: program.hopeSchoolLink || "",
          status: program.status,
        }
      : blankProgram,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy || !form.name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const input: ProgramInput = {
        ...form,
        description: form.description || null,
        startDate: form.startDate || null,
        endDate: form.endDate || null,
        hopeSchoolLink: form.hopeSchoolLink || null,
      };
      const saved = program
        ? await programsApi.update(program.id, input)
        : await programsApi.create(input);
      await queryClient.invalidateQueries({
        queryKey: coordinatorQueryKeys.programs.all,
      });
      onSaved?.(saved);
      onClose();
    } catch (submitError) {
      setError(normalizeApiError(submitError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={busy ? undefined : onClose}
        title={program ? "Edit program" : "Create program"}
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={busy || !form.name.trim()} onClick={submit}>
              {busy ? "Saving…" : "Save program"}
            </Button>
          </>
        }
      >
        {error && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}
        <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
          <Field label="Program name" required>
            <input
              value={form.name}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  name: event.target.value,
                }))
              }
            />
          </Field>
          {program ? (
            <Field label="Status">
              <select
                value={form.status}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    status: event.target.value as ProgramStatus,
                  }))
                }
              >
                {(["Draft", "Active", "Completed"] as ProgramStatus[]).map(
                  (status) => (
                    <option key={status}>{status}</option>
                  ),
                )}
              </select>
            </Field>
          ) : null}
          <Field label="Start date">
            <input
              type="date"
              value={form.startDate}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  startDate: event.target.value,
                }))
              }
            />
          </Field>
          <Field label="End date">
            <input
              type="date"
              value={form.endDate}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  endDate: event.target.value,
                }))
              }
            />
          </Field>
          <Field label="School reference">
            <input
              value={form.hopeSchoolLink}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  hopeSchoolLink: event.target.value,
                }))
              }
            />
          </Field>
          <Field label="Description">
            <textarea
              rows={4}
              value={form.description}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
            />
          </Field>
        </div>
      </Modal>
    </>
  );
}
