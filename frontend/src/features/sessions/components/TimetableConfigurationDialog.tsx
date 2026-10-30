import type { ApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { formatNumber } from "@/shared/i18n/formatting";
import { useTranslation } from "@/shared/i18n";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { Button, Field, InlineNotice, Modal } from "@/components/ui";
import {
  timetableApi,
  timetableConfigurationKey,
  slotTime,
  type TimetableConfiguration,
} from "@/features/sessions/api/timetableApi";
import { normalizeApiError } from "@/shared/api/apiError";

export default function TimetableConfigurationDialog({
  configuration,
  onClose,
  onSaved,
}: {
  configuration: TimetableConfiguration;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [expectedVersion] = useState(configuration.version);
  const [slots, setSlots] = useState(() =>
    configuration.slots.map((slot) => ({
      startTime: slotTime(slot.startTime),
      endTime: slotTime(slot.endTime),
    })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const pending = useRef(false);
  const valid =
    slots.length > 0 &&
    slots.every(
      (slot) => slot.startTime && slot.endTime && slot.startTime < slot.endTime,
    ) &&
    new Set(slots.map((slot) => slot.startTime)).size === slots.length;
  const save = async () => {
    if (pending.current || !valid) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await timetableApi.save({
        expectedVersion,
        slots: [...slots]
          .sort((left, right) => left.startTime.localeCompare(right.startTime))
          .map((slot, index) => ({ ...slot, number: index + 1 })),
      });
      queryClient.setQueryData(timetableConfigurationKey, result);
      await queryClient.invalidateQueries({
        queryKey: timetableConfigurationKey,
      });
      onSaved();
      onClose();
    } catch (failure) {
      setError(normalizeApiError(failure));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      title={t("timetable:settingsTitle")}
      description={t("timetable:settingsDescription")}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {t("common:actions.cancel")}
          </Button>
          <Button disabled={!valid || busy} isLoading={busy} onClick={save}>
            {t("timetable:saveSlots")}
          </Button>
        </>
      }
    >
      <p className="mb-5 mt-0 text-sm text-ink-muted">
        {configuration.isDefault ? t("timetable:defaultHelp") + " " : ""}
        {t("timetable:settingsHelp")}
      </p>
      {error ? (
        <div className="mb-4">
          <InlineNotice tone="danger" title={t("timetable:settingsFailed")}>
            {getErrorMessage(error)}
          </InlineNotice>
          <Button
            className="mt-2"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => {
              void queryClient.invalidateQueries({
                queryKey: timetableConfigurationKey,
              });
              onClose();
            }}
          >
            {t("timetable:reloadSettings")}
          </Button>
        </div>
      ) : null}
      <fieldset disabled={busy} className="m-0 grid min-w-0 gap-3 border-0 p-0">
        <legend className="sr-only">{t("timetable:dailySlots")}</legend>
        {slots.map((slot, index) => (
          <div
            key={index}
            className="grid min-w-0 grid-cols-2 items-end gap-3 rounded-xl border border-line p-3"
          >
            <div className="col-span-2 flex min-w-0 items-center justify-between gap-3">
              <p className="m-0 text-sm font-semibold">
                {t("timetable:schoolSlot", { number: formatNumber(index + 1) })}
                {slot.startTime &&
                slot.endTime &&
                slot.endTime > slot.startTime ? (
                  <span className="ml-2 font-normal text-ink-muted">
                    {t("timetable:minutes", {
                      count: formatNumber(
                        Number(slot.endTime.slice(0, 2)) * 60 +
                          Number(slot.endTime.slice(3)) -
                          (Number(slot.startTime.slice(0, 2)) * 60 +
                            Number(slot.startTime.slice(3))),
                      ),
                    })}
                  </span>
                ) : null}
              </p>
              <Button
                variant="ghost"
                aria-label={t("timetable:removeSlot", {
                  number: formatNumber(index + 1),
                })}
                icon={Trash2}
                onClick={() =>
                  setSlots((current) => current.filter((_, i) => i !== index))
                }
              >
                <span className="sr-only">{t("timetable:remove")}</span>
              </Button>
            </div>
            <Field label={t("timetable:start")} required>
              <input
                type="time"
                className="min-w-0 max-w-full px-2 text-base"
                value={slot.startTime}
                onChange={(event) =>
                  setSlots((current) =>
                    current.map((item, i) =>
                      i === index
                        ? { ...item, startTime: event.target.value }
                        : item,
                    ),
                  )
                }
              />
            </Field>
            <Field label={t("timetable:end")} required>
              <input
                type="time"
                className="min-w-0 max-w-full px-2 text-base"
                value={slot.endTime}
                onChange={(event) =>
                  setSlots((current) =>
                    current.map((item, i) =>
                      i === index
                        ? { ...item, endTime: event.target.value }
                        : item,
                    ),
                  )
                }
              />
            </Field>
          </div>
        ))}
        {!valid && slots.length ? (
          <p role="status" className="m-0 text-sm text-danger">
            {t("timetable:invalidSlots")}
          </p>
        ) : null}
        <Button
          className="justify-self-start"
          variant="outline"
          icon={Plus}
          disabled={slots.length >= 48}
          onClick={() =>
            setSlots((current) => [...current, { startTime: "", endTime: "" }])
          }
        >
          {t("timetable:addSlot")}
        </Button>
      </fieldset>
    </Modal>
  );
}
