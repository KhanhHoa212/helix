import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { Session } from "@/features/sessions/types";
import { normalizeApiError, ApiError } from "@/shared/api/apiError";

type Draft = {
  title: string;
  meetingLink: string;
  recordingLink: string;
  notes: string;
};
type Field = keyof Draft;
const fields: Field[] = ["title", "meetingLink", "recordingLink", "notes"];
const values = (session: Session): Draft => ({
  title: session.title ?? "",
  meetingLink: session.meetingLink ?? "",
  recordingLink: session.recordingLink ?? "",
  notes: session.notes ?? "",
});
const clean = (value: string) => value.trim();

/** One versioned writer for explicit link saves, the edit dialog and debounced notes. */
export function useSessionTeachingEditor(
  session: Session,
  editable: boolean,
  autoSave = true,
) {
  const client = useQueryClient();
  const [draft, setDraft] = useState(() => values(session));
  const [baseline, setBaseline] = useState(() => values(session));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const currentDraft = useRef(draft);
  const confirmed = useRef(session);
  const pending = useRef(false);
  const failedFields = useRef<readonly Field[]>([]);
  const mounted = useRef(true);
  useEffect(() => {
    currentDraft.current = draft;
  }, [draft]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (pending.current || session.updatedAt === confirmed.current.updatedAt)
      return;
    const old = values(confirmed.current);
    const next = values(session);
    const overlaps = fields.filter(
      (field) =>
        clean(currentDraft.current[field]) !== clean(old[field]) &&
        clean(next[field]) !== clean(old[field]) &&
        clean(currentDraft.current[field]) !== clean(next[field]),
    );
    if (overlaps.length) {
      failedFields.current = overlaps;
      setError(
        new ApiError({
          status: 409,
          code: "SESSION_CHANGED",
          message:
            "The session was changed by another request. Refresh and try again.",
        }),
      );
    }
    confirmed.current = session;
    setBaseline(next);
    setDraft(
      (previous) =>
        Object.fromEntries(
          fields.map((field) => [
            field,
            clean(previous[field]) === clean(old[field])
              ? next[field]
              : previous[field],
          ]),
        ) as Draft,
    );
  }, [session]);
  const dirty = fields.some(
    (field) => clean(draft[field]) !== clean(baseline[field]),
  );
  const save = async (
    selected: readonly Field[],
    override?: Draft,
    expectedVersion?: string,
  ): Promise<boolean> => {
    if (!editable || pending.current) return false;
    const input = override ?? currentDraft.current;
    const changed = selected.filter(
      (field) =>
        clean(input[field]) !== clean(values(confirmed.current)[field]),
    );
    if (!changed.length) {
      setError(null);
      setSaved(true);
      return true;
    }
    pending.current = true;
    setBusy(true);
    setError(null);
    setSaved(false);
    const base = confirmed.current;
    const payload = values(base);
    for (const field of changed) payload[field] = clean(input[field]);
    try {
      const response = await sessionsApi.updateTeachingDetails(session.id, {
        title: payload.title || null,
        meetingLink: payload.meetingLink || null,
        recordingLink: payload.recordingLink || null,
        notes: payload.notes || null,
        expectedUpdatedAt: expectedVersion ?? base.updatedAt,
      });
      // The command response omits the ordinal computed by the GET endpoint.
      const next = {
        ...response,
        classSessionNumber:
          response.classSessionNumber ?? base.classSessionNumber,
      };
      confirmed.current = next;
      client.setQueryData(["session-detail", session.id], next);
      client.setQueryData<Session[]>(
        ["class-sessions", session.classId, "all", "non-cancelled"],
        (previous) =>
          previous?.map((row) =>
            row.id === session.id
              ? {
                  ...row,
                  title: next.title,
                  meetingLink: next.meetingLink,
                  recordingLink: next.recordingLink,
                  notes: next.notes,
                  updatedAt: next.updatedAt,
                }
              : row,
          ),
      );
      void client.invalidateQueries({ queryKey: ["sessions"] });
      if (mounted.current) {
        setBaseline(values(next));
        if (override)
          setDraft((previous) => ({
            ...previous,
            ...Object.fromEntries(
              changed.map((field) => [field, next[field] ?? ""]),
            ),
          }));
        setSaved(true);
      }
      return true;
    } catch (failure) {
      failedFields.current = selected;
      if (mounted.current) setError(normalizeApiError(failure));
      // Refresh the version without replacing the user's changed fields. Retry stays explicit.
      try {
        const latest = await sessionsApi.get(session.id);
        const old = values(confirmed.current);
        confirmed.current = latest;
        client.setQueryData(["session-detail", session.id], latest);
        if (mounted.current) {
          setBaseline(values(latest));
          setDraft(
            (previous) =>
              Object.fromEntries(
                fields.map((field) => [
                  field,
                  clean(previous[field]) === clean(old[field])
                    ? values(latest)[field]
                    : previous[field],
                ]),
              ) as Draft,
          );
          if (
            changed.every(
              (field) => clean(values(latest)[field]) === clean(payload[field]),
            )
          ) {
            setError(null);
            setSaved(true);
            return true;
          }
        }
      } catch {
        /* Keep the draft and its original version while offline. */
      }
      return false;
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  useEffect(() => {
    if (
      !editable ||
      !autoSave ||
      busy ||
      error ||
      clean(draft.notes) === clean(baseline.notes)
    )
      return;
    const timer = window.setTimeout(() => void save(["notes"]), 900);
    return () => window.clearTimeout(timer);
    // The other fields use explicit saves; changing them must not reset the note timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.notes, baseline.notes, editable, autoSave, busy, error]);
  return {
    draft,
    busy,
    error,
    saved,
    dirty,
    save,
    retry: () =>
      save(failedFields.current.length ? failedFields.current : fields),
    setField: (field: Field, value: string) => {
      currentDraft.current = { ...currentDraft.current, [field]: value };
      setDraft(currentDraft.current);
      setSaved(false);
    },
    discard: () => {
      currentDraft.current = values(confirmed.current);
      setDraft(currentDraft.current);
      setError(null);
    },
    clearError: () => setError(null),
  };
}
