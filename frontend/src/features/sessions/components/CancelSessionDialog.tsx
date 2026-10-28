import { useTranslation } from "@/shared/i18n";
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
  const { t } = useTranslation();
  const [reason, setReason] = useState("");
  return (
    <Modal
      open={open}
      title={t("academic:classSessions.cancelTitle")}
      description={t("academic:classSessions.cancelHint")}
      onClose={busy ? undefined : onCancel}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            {t("academic:classSessions.keep")}
          </Button>
          <Button
            disabled={busy || !reason.trim()}
            onClick={() => void onConfirm(reason.trim())}
          >
            {busy
              ? t("academic:classSessions.cancelling")
              : t("academic:classSessions.cancel")}
          </Button>
        </>
      }
    >
      {error && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <Field label={t("academic:classSessions.cancelReason")} required>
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
