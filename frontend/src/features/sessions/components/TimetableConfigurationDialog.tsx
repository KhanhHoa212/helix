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
  const queryClient = useQueryClient();
  const [expectedVersion] = useState(configuration.version);
  const [slots, setSlots] = useState(() =>
    configuration.slots.map((slot) => ({
      startTime: slotTime(slot.startTime),
      endTime: slotTime(slot.endTime),
    })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
    setError("");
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
      setError(normalizeApiError(failure).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      title="School-wide time slots"
      description="Set the daily slots available to every class."
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!valid || busy} isLoading={busy} onClick={save}>
            Save slots
          </Button>
        </>
      }
    >
      <p className="mb-5 mt-0 text-sm text-ink-muted">
        {configuration.isDefault
          ? "The current school schedule is loaded as your starting configuration. "
          : ""}
        Changes apply school-wide. Slots are numbered by start time when saved.
        Existing sessions keep their assigned times.
      </p>
      {error ? (
        <div className="mb-4">
          <InlineNotice tone="danger" title="Slots could not be saved">
            {error}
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
            Close and reload configuration
          </Button>
        </div>
      ) : null}
      <fieldset disabled={busy} className="m-0 grid min-w-0 gap-3 border-0 p-0">
        <legend className="sr-only">Daily school slots</legend>
        {slots.map((slot, index) => (
          <div
            key={index}
            className="grid min-w-0 grid-cols-2 items-end gap-3 rounded-xl border border-line p-3"
          >
            <div className="col-span-2 flex min-w-0 items-center justify-between gap-3">
              <p className="m-0 text-sm font-semibold">
                Slot {index + 1}
                {slot.startTime &&
                slot.endTime &&
                slot.endTime > slot.startTime ? (
                  <span className="ml-2 font-normal text-ink-muted">
                    {Number(slot.endTime.slice(0, 2)) * 60 +
                      Number(slot.endTime.slice(3)) -
                      (Number(slot.startTime.slice(0, 2)) * 60 +
                        Number(slot.startTime.slice(3)))}{" "}
                    min
                  </span>
                ) : null}
              </p>
              <Button
                variant="ghost"
                aria-label={`Remove slot ${index + 1}`}
                icon={Trash2}
                onClick={() =>
                  setSlots((current) => current.filter((_, i) => i !== index))
                }
              >
                <span className="sr-only">Remove</span>
              </Button>
            </div>
            <Field label="Start" required>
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
            <Field label="End" required>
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
            Each slot needs a unique start time and an end time after its start.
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
          Add slot
        </Button>
      </fieldset>
    </Modal>
  );
}
