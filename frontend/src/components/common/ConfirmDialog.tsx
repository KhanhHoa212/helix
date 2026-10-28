import React from "react";
import { Button, Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  tone = "danger",
  busy = false,
  error,
  onCancel,
  onConfirm,
  cancelLabel,
  helpText,
}: {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  tone?: "danger" | "primary" | "secondary" | "ghost" | "light";
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  cancelLabel?: string;
  helpText?: string;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      open={open}
      title={title}
      description={description}
      onClose={busy ? undefined : onCancel}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            {cancelLabel ?? t("actions.cancel")}
          </Button>
          <Button variant={tone} disabled={busy} onClick={onConfirm}>
            {busy
              ? t("actions.working")
              : (confirmLabel ?? t("actions.confirm"))}
          </Button>
        </>
      }
    >
      {(helpText ?? t("confirmation.help")) && (
        <p>{helpText ?? t("confirmation.help")}</p>
      )}
      {error && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}
    </Modal>
  );
}
