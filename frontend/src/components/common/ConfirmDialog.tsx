import React from "react";
import { Button, Modal } from "@/components/ui";

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  tone = "danger",
  busy = false,
  onCancel,
  onConfirm,
  cancelLabel = "Cancel",
  helpText = "Please review the consequence before continuing.",
}: {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  tone?: "danger" | "primary" | "secondary" | "ghost" | "light";
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  cancelLabel?: string;
  helpText?: string;
}) {
  return (
    <Modal
      open={open}
      title={title}
      description={description}
      onClose={busy ? undefined : onCancel}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant={tone} disabled={busy} onClick={onConfirm}>
            {busy ? "Working…" : confirmLabel}
          </Button>
        </>
      }
    >
      {helpText && <p>{helpText}</p>}
    </Modal>
  );
}
