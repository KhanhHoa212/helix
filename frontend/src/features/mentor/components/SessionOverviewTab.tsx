import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Calendar,
  Clock,
  Edit3,
  ExternalLink,
  FileVideo,
  User,
  Video,
} from "lucide-react";
import { Button, Modal, fieldControlClassName } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { MentorNotice, mentorMessage } from "@/features/mentor/i18n";
import type { Session } from "@/features/sessions/types";
import { useTranslation } from "@/shared/i18n";
import { useUnsavedChanges } from "@/shared/hooks/useUnsavedChanges";
import { formatDate } from "@/shared/utils/date";
import { normalizeApiError } from "@/shared/api/apiError";
import { googleCalendarApi } from "@/features/sessions/api/googleCalendarApi";
import { toast } from "@/shared/utils/toast";
import { useSessionTeachingEditor } from "../hooks/useSessionTeachingEditor";

interface Props {
  session: Session;
  isSessionMentor: boolean;
  onSessionUpdated: () => void;
}
function safeLink(value: string | null | undefined) {
  try {
    return value && /^https?:$/.test(new URL(value).protocol)
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}
export function SessionOverviewTab({
  session,
  isSessionMentor,
  onSessionUpdated,
}: Props) {
  const { t } = useTranslation("mentor");
  const [searchParams, setSearchParams] = useSearchParams();
  const meetCallbackHandled = useRef(false);
  const canEdit = isSessionMentor && session.status !== "Cancelled";
  const editor = useSessionTeachingEditor(session, canEdit, false);
  const [editing, setEditing] = useState(false);
  const [creatingMeet, setCreatingMeet] = useState(false);
  const [draft, setDraft] = useState(editor.draft);
  const [version, setVersion] = useState(session.updatedAt);
  const dirty =
    editing &&
    (["title", "meetingLink", "recordingLink"] as const).some(
      (field) => draft[field] !== editor.draft[field],
    );
  const blocker = useUnsavedChanges(dirty || editor.busy);
  useEffect(() => {
    if (blocker.state === "blocked" && !editing && !editor.busy)
      blocker.proceed();
  }, [blocker, editing, editor.busy]);
  useEffect(() => {
    const result = searchParams.get("googleMeet");
    if (!result || meetCallbackHandled.current) return;
    meetCallbackHandled.current = true;
    const next = new URLSearchParams(searchParams);
    next.delete("googleMeet");
    setSearchParams(next, { replace: true });
    if (result === "created") {
      toast.success(t("googleMeetCreated"), { id: "google-meet-connect" });
      onSessionUpdated();
    } else if (result === "pending") {
      toast.info(t("googleMeetPending"), { id: "google-meet-connect" });
      window.setTimeout(onSessionUpdated, 4000);
    } else if (result === "unsupported") {
      toast.error(t("googleMeetUnsupported"), { id: "google-meet-connect" });
    } else if (result === "account_in_use") {
      toast.error(t("googleMeetAccountInUse"), { id: "google-meet-connect" });
    } else if (result === "cancelled") {
      toast.info(t("googleMeetCancelled"), { id: "google-meet-connect" });
    } else if (result === "ended") {
      toast.error(t("googleMeetSessionEnded"), { id: "google-meet-connect" });
    } else {
      toast.error(t("googleMeetFailed"), { id: "google-meet-connect" });
    }
  }, [searchParams, setSearchParams, t, onSessionUpdated]);
  const close = () => {
    setEditing(false);
    editor.clearError();
  };
  const meeting = safeLink(session.meetingLink),
    recording = safeLink(session.recordingLink);
  const [nowMs] = useState(() => Date.now());
  const slotEndMs = Date.parse(
    `${session.sessionDate}T${session.endTime}+07:00`,
  );
  const canCreateMeet =
    canEdit &&
    !meeting &&
    (!Number.isNaN(slotEndMs) ? slotEndMs > nowMs : true);
  const handleCreateMeet = async () => {
    if (creatingMeet) return;
    setCreatingMeet(true);
    try {
      const res = await googleCalendarApi.createSessionMeet(session.id);
      if (res.meetingLink) {
        toast.success(t("googleMeetCreated"));
        onSessionUpdated();
      } else if (res.pending) {
        toast.info(t("googleMeetPending"));
        window.setTimeout(onSessionUpdated, 4000);
      } else if (res.issue === "UnsupportedAccount") {
        toast.error(t("googleMeetUnsupported"));
      } else {
        toast.error(t("googleMeetFailed"));
      }
    } catch (e) {
      const code = normalizeApiError(e).code;
      if (code === "CALENDAR_RECONNECT") {
        try {
          const auth = await googleCalendarApi.connect({
            meetSessionId: session.id,
          });
          const url = new URL(auth.authorizationUrl);
          if (
            url.origin !== "https://accounts.google.com" ||
            url.pathname !== "/o/oauth2/v2/auth"
          ) {
            throw new Error("Invalid authorization destination");
          }
          window.location.assign(auth.authorizationUrl);
          return;
        } catch {
          toast.error(t("googleMeetConnectFirst"));
        }
      } else if (code === "CALENDAR_NOT_CONFIGURED") {
        toast.error(t("googleMeetUnavailable"));
      } else if (code === "CALENDAR_SESSION_ENDED") {
        toast.error(t("googleMeetSessionEnded"));
      } else {
        toast.error(t("googleMeetFailed"));
      }
    } finally {
      setCreatingMeet(false);
    }
  };
  return (
    <section
      className="min-w-0 space-y-5"
      data-session-overview
      data-session-id={session.id}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <h3 className="text-base font-semibold text-ink">
          {t("workflowSessionInfo")}
        </h3>
        {canEdit && (
          <Button
            size="sm"
            variant="secondary"
            icon={Edit3}
            onClick={() => {
              setDraft(editor.draft);
              setVersion(session.updatedAt);
              editor.clearError();
              setEditing(true);
            }}
          >
            {t("editDetails")}
          </Button>
        )}
      </div>
      <dl className="grid gap-3 sm:grid-cols-3">
        {[
          {
            label: t("date"),
            value: formatDate(session.sessionDate),
            icon: Calendar,
          },
          {
            label: t("time"),
            value: `${session.startTime.slice(0, 5)}–${session.endTime.slice(0, 5)}`,
            icon: Clock,
          },
          { label: t("mentor"), value: session.mentorName || "—", icon: User },
        ].map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface-muted p-3"
          >
            <Icon className="size-4 shrink-0 text-brand-700" aria-hidden />
            <div className="min-w-0">
              <dt className="text-xs text-ink-muted">{label}</dt>
              <dd className="mt-1 break-words text-sm font-medium text-ink [overflow-wrap:anywhere]">
                {value}
              </dd>
            </div>
          </div>
        ))}
      </dl>
      <div className="grid gap-3 md:grid-cols-2">
        {[
          {
            key: "meeting",
            label: t("onlineClassroom"),
            url: meeting,
            empty: t("noMeetingLinkProvided"),
            action: t("joinClassroom"),
            icon: Video,
          },
          {
            key: "recording",
            label: t("recordingLink"),
            url: recording,
            empty: t("noRecordingAvailableYet"),
            action: t("workflowWatchRecording"),
            icon: FileVideo,
          },
        ].map(({ key, label, url, empty, action, icon: Icon }) => (
          <div key={key} className="min-w-0 rounded-xl border border-line p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h4 className="flex items-center gap-2 text-sm font-medium text-ink">
                <Icon className="size-4 shrink-0 text-brand-700" aria-hidden />
                {label}
              </h4>
              {url ? (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line-dark px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50"
                >
                  <ExternalLink className="size-3.5" aria-hidden />
                  {action}
                </a>
              ) : key === "meeting" && canCreateMeet ? (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={Video}
                  disabled={creatingMeet}
                  onClick={() => void handleCreateMeet()}
                >
                  {creatingMeet
                    ? t("creatingGoogleMeet")
                    : t("createGoogleMeet")}
                </Button>
              ) : null}
            </div>
            <p className="mt-2 break-words text-sm leading-5 text-ink-muted [overflow-wrap:anywhere]">
              {url || empty}
            </p>
          </div>
        ))}
      </div>
      <Modal
        open={editing}
        title={t("editTeachingDetails")}
        size="md"
        onClose={editor.busy ? undefined : close}
        closeOnBackdrop={false}
      >
        <form
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (
              await editor.save(
                ["title", "meetingLink", "recordingLink"],
                draft,
                version,
              )
            ) {
              setEditing(false);
              toast.success(
                <MentorNotice
                  message={mentorMessage("teachingDetailsUpdatedSuccessfully")}
                />,
                { id: `session-teaching:${session.id}`, duration: 2500 },
              );
              onSessionUpdated();
            }
          }}
        >
          <fieldset disabled={editor.busy} className="min-w-0 space-y-4">
            {(
              [
                ["title", "sessionTopicTitle"],
                ["meetingLink", "meetingLinkGoogleMeetZoom"],
                ["recordingLink", "recordingLink"],
              ] as const
            ).map(([field, label]) => (
              <label
                key={field}
                className="block space-y-1.5 text-xs font-medium text-ink"
              >
                <span>{t(label)}</span>
                <input
                  aria-label={t(label)}
                  className={`${fieldControlClassName} rounded-xl text-base md:text-sm`}
                  type={field === "title" ? "text" : "url"}
                  pattern={field === "title" ? undefined : "https://.*"}
                  maxLength={field === "title" ? 255 : 500}
                  value={draft[field]}
                  onChange={(event) =>
                    setDraft({ ...draft, [field]: event.target.value })
                  }
                  placeholder={field === "title" ? undefined : "https://..."}
                />
              </label>
            ))}
          </fieldset>
          {editor.error && (
            <p role="alert" className="text-sm text-red-700">
              {editor.error.status === 409 ? (
                t("workflowConflict")
              ) : (
                <MentorNotice message={editor.error} />
              )}
            </p>
          )}
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" disabled={editor.busy} onClick={close}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={editor.busy}>
              {editor.busy ? t("saving2") : t("saveChanges")}
            </Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={blocker.state === "blocked"}
        busy={editor.busy}
        title={t("workflowUnsavedTitle")}
        description={t("workflowUnsavedBody")}
        confirmLabel={t("workflowLeave")}
        onCancel={() => blocker.state === "blocked" && blocker.reset()}
        onConfirm={() => {
          editor.discard();
          if (blocker.state === "blocked") blocker.proceed();
        }}
      />
    </section>
  );
}
