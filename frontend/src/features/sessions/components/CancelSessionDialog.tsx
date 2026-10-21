import { useState } from "react";
import { Button, Field, Modal } from "@/components/ui";

export default function CancelSessionDialog({
  open,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: (reason: string) => void | Promise<void>;
}) {
  const [reason, setReason] = useState("");
  return (
    <Modal
      open={open}
      title="Cancel session?"
      description="Only a session that has not started can be cancelled. The session and its linked content will remain in history."
      onClose={busy ? undefined : onCancel}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            Keep session
          </Button>
          <Button
            disabled={busy || !reason.trim()}
            onClick={() => void onConfirm(reason.trim())}
          >
            {busy ? "Cancelling…" : "Cancel session"}
          </Button>
        </>
      }
    >
      {error && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <Field label="Cancellation reason" required>
        <textarea
          maxLength={500}
          rows={3}
          disabled={busy}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
    </Modal>
  );
}
