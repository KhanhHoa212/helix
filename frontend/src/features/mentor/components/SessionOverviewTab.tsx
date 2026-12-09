import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileVideo,
  Loader2,
  RotateCcw,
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
import { cn } from "@/shared/utils/cn";
import { useSessionTeachingEditor } from "../hooks/useSessionTeachingEditor";

interface Props {
  session: Session;
  isSessionMentor: boolean;
  onSessionUpdated: () => void;
}

type MeetPhase =
  | "idle"
  | "connecting"
  | "creating"
  | "finalizing"
  | "redirecting"
  | "pending"
  | "error";

const MEET_PROGRESS_CSS = `
@keyframes meet-indeterminate {
  0% { transform: translate3d(-100%, 0, 0); }
  100% { transform: translate3d(260%, 0, 0); }
}
.meet-progress-bar {
  animation: meet-indeterminate 1.35s cubic-bezier(0.4, 0, 0.2, 1) infinite;
  will-change: transform;
}
`;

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
  const meetTimersRef = useRef<number[]>([]);
  const mountedRef = useRef(true);
  const canEdit = isSessionMentor && session.status !== "Cancelled";
  const editor = useSessionTeachingEditor(session, canEdit, false);
  const [editing, setEditing] = useState(false);
  const [meetPhase, setMeetPhase] = useState<MeetPhase>("idle");
  const [meetErrorText, setMeetErrorText] = useState<string | null>(null);
  // Instant optimistic link state (undefined = defer to server session.meetingLink)
  const [optimisticMeet, setOptimisticMeet] = useState<
    string | null | undefined
  >(undefined);
  const [justCreated, setJustCreated] = useState(false);
  const [draft, setDraft] = useState(editor.draft);
  const [version, setVersion] = useState(session.updatedAt);

  const creatingMeet =
    meetPhase === "connecting" ||
    meetPhase === "creating" ||
    meetPhase === "finalizing" ||
    meetPhase === "redirecting";

  const clearMeetTimers = () => {
    for (const id of meetTimersRef.current) window.clearTimeout(id);
    meetTimersRef.current = [];
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearMeetTimers();
    };
  }, []);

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
      meetTimersRef.current.push(window.setTimeout(onSessionUpdated, 4000));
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

  const meeting = safeLink(
    optimisticMeet !== undefined ? optimisticMeet : session.meetingLink,
  );
  const recording = safeLink(session.recordingLink);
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
    clearMeetTimers();
    setMeetErrorText(null);
    // Instant t=0ms visual feedback: show live progress immediately instead of freezing
    setMeetPhase("connecting");
    meetTimersRef.current.push(
      window.setTimeout(() => {
        if (mountedRef.current)
          setMeetPhase((p) => (p === "connecting" ? "creating" : p));
      }, 900),
      window.setTimeout(() => {
        if (mountedRef.current)
          setMeetPhase((p) => (p === "creating" ? "finalizing" : p));
      }, 2800),
    );

    try {
      const res = await googleCalendarApi.createSessionMeet(session.id);
      clearMeetTimers();
      if (!mountedRef.current) return;
      if (res.meetingLink) {
        // Show the real link IMMEDIATELY without waiting for full session list refetch
        setOptimisticMeet(res.meetingLink);
        setJustCreated(true);
        setMeetPhase("idle");
        toast.success(t("googleMeetCreated"));
        onSessionUpdated();
      } else if (res.pending) {
        setMeetPhase("pending");
        toast.info(t("googleMeetPending"));
        meetTimersRef.current.push(
          window.setTimeout(async () => {
            if (!mountedRef.current) return;
            try {
              const retry = await googleCalendarApi.createSessionMeet(
                session.id,
              );
              if (!mountedRef.current) return;
              if (retry.meetingLink) {
                setOptimisticMeet(retry.meetingLink);
                setJustCreated(true);
                setMeetPhase("idle");
                toast.success(t("googleMeetCreated"));
                onSessionUpdated();
              } else {
                setMeetPhase("idle");
                onSessionUpdated();
              }
            } catch {
              setMeetPhase("idle");
              onSessionUpdated();
            }
          }, 3000),
        );
      } else if (res.issue === "UnsupportedAccount") {
        setMeetPhase("error");
        setMeetErrorText(t("googleMeetUnsupported"));
        toast.error(t("googleMeetUnsupported"));
      } else {
        setMeetPhase("error");
        setMeetErrorText(t("googleMeetFailed"));
        toast.error(t("googleMeetFailed"));
      }
    } catch (e) {
      clearMeetTimers();
      if (!mountedRef.current) return;
      const code = normalizeApiError(e).code;
      if (code === "CALENDAR_RECONNECT") {
        setMeetPhase("redirecting");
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
          setMeetPhase("error");
          setMeetErrorText(t("googleMeetConnectFirst"));
          toast.error(t("googleMeetConnectFirst"));
        }
      } else if (code === "CALENDAR_NOT_CONFIGURED") {
        setMeetPhase("error");
        setMeetErrorText(t("googleMeetUnavailable"));
        toast.error(t("googleMeetUnavailable"));
      } else if (code === "CALENDAR_SESSION_ENDED") {
        setMeetPhase("error");
        setMeetErrorText(t("googleMeetSessionEnded"));
        toast.error(t("googleMeetSessionEnded"));
      } else {
        setMeetPhase("error");
        setMeetErrorText(t("googleMeetFailed"));
        toast.error(t("googleMeetFailed"));
      }
    }
  };

  const meetProgressText =
    meetPhase === "connecting"
      ? t("creatingMeetStepConnect")
      : meetPhase === "creating"
        ? t("creatingMeetStepRoom")
        : meetPhase === "finalizing"
          ? t("creatingMeetStepAlmost")
          : meetPhase === "redirecting"
            ? t("creatingMeetRedirecting")
            : meetPhase === "pending"
              ? t("googleMeetPending")
              : null;

  return (
    <section
      className="min-w-0 space-y-5"
      data-session-overview
      data-session-id={session.id}
    >
      <style>{MEET_PROGRESS_CSS}</style>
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
              setDraft({
                ...editor.draft,
                meetingLink:
                  optimisticMeet !== undefined
                    ? (optimisticMeet ?? "")
                    : editor.draft.meetingLink,
              });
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
        ].map(({ key, label, url, empty, action, icon: Icon }) => {
          const isMeetBusy = key === "meeting" && creatingMeet;
          const isMeetPending = key === "meeting" && meetPhase === "pending";
          const isMeetError =
            key === "meeting" &&
            meetPhase === "error" &&
            Boolean(meetErrorText);
          return (
            <div
              key={key}
              data-meet-card={key === "meeting" ? meetPhase : undefined}
              className={cn(
                "min-w-0 rounded-xl border p-4 transition-colors duration-200",
                isMeetBusy || isMeetPending
                  ? "border-brand-300 bg-brand-50/40"
                  : key === "meeting" && justCreated && url
                    ? "border-emerald-500/40 bg-emerald-500/5"
                    : "border-line bg-surface",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 className="flex items-center gap-2 text-sm font-medium text-ink">
                  <Icon
                    className="size-4 shrink-0 text-brand-700"
                    aria-hidden
                  />
                  {label}
                  {key === "meeting" && justCreated && url && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="size-3" aria-hidden />
                      {t("googleMeetReadyBadge")}
                    </span>
                  )}
                </h4>
                {url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line-dark bg-surface px-3 py-1.5 text-xs font-semibold text-brand-700 transition-colors hover:border-brand-300 hover:bg-surface-hover"
                  >
                    <ExternalLink className="size-3.5" aria-hidden />
                    {action}
                  </a>
                ) : key === "meeting" && canCreateMeet ? (
                  <button
                    type="button"
                    disabled={creatingMeet}
                    onClick={() => void handleCreateMeet()}
                    className={cn(
                      "inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600",
                      creatingMeet
                        ? "cursor-wait border-brand-300 bg-brand-600 text-white"
                        : isMeetError
                          ? "cursor-pointer border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15"
                          : "cursor-pointer border-line-dark bg-surface text-ink hover:border-brand-300 hover:bg-surface-hover",
                    )}
                  >
                    {creatingMeet ? (
                      <Loader2
                        className="size-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : isMeetError ? (
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                    ) : (
                      <Video className="size-3.5" aria-hidden="true" />
                    )}
                    {creatingMeet
                      ? t("creatingGoogleMeet")
                      : isMeetError
                        ? t("googleMeetRetry")
                        : t("createGoogleMeet")}
                  </button>
                ) : null}
              </div>

              {isMeetBusy || isMeetPending ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="mt-3 space-y-2"
                >
                  <div className="flex items-center gap-2 text-xs font-medium text-brand-700">
                    <span className="size-2 animate-pulse rounded-full bg-brand-600" />
                    <span>{meetProgressText}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                    <div className="meet-progress-bar h-full w-2/5 rounded-full bg-brand-600" />
                  </div>
                </div>
              ) : isMeetError ? (
                <p
                  role="alert"
                  className="mt-2 break-words text-xs font-medium text-amber-700"
                >
                  {meetErrorText}
                </p>
              ) : url ? (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-block break-words text-sm leading-5 text-brand-700 underline-offset-2 hover:underline [overflow-wrap:anywhere]"
                >
                  {url}
                </a>
              ) : (
                <p className="mt-2 break-words text-sm leading-5 text-ink-muted [overflow-wrap:anywhere]">
                  {empty}
                </p>
              )}
            </div>
          );
        })}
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
              setOptimisticMeet(draft.meetingLink.trim() || null);
              setJustCreated(false);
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
