import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ExternalLink,
  Loader2,
} from "lucide-react";
import { Button, buttonClassName } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthContext";
import { googleCalendarApi } from "@/features/sessions/api/googleCalendarApi";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";
import { normalizeApiError } from "@/shared/api/apiError";
import { toast } from "@/shared/utils/toast";

export const googleCalendarProfilePath = "/profile?tab=calendar";

function useCalendarStatus(live: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["google-calendar", user?.id],
    queryFn: ({ signal }) => googleCalendarApi.status(signal),
    enabled: Boolean(user),
    staleTime: 30_000,
    refetchInterval: (q) => {
      const value = q.state.data;
      if (value?.phase === "Queued" || value?.phase === "Syncing") return 5_000;
      if (!value?.connected) return false;
      return live ? 15_000 : 60_000;
    },
  });
}

/** Timetable shortcut. A linked account opens the calendar itself; otherwise the profile page manages the connection. */
export default function GoogleCalendarConnection() {
  const { t } = useTranslation("googleCalendar");
  const value = useCalendarStatus(false).data;
  const needsReconnect = value?.connected && value.phase === "Reconnect";
  if (value?.connected && !needsReconnect && value.calendarUrl)
    return (
      <a
        href={value.calendarUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={t("openCalendar")}
        className={buttonClassName({ variant: "secondary" })}
      >
        <CalendarDays size={17} aria-hidden="true" />
        Google Calendar
        <Check
          size={14}
          className="text-emerald-700"
          aria-label={t("connected")}
        />
        <ExternalLink size={13} className="text-ink-muted" aria-hidden />
      </a>
    );
  return (
    <Link
      to={googleCalendarProfilePath}
      className={buttonClassName({ variant: "secondary" })}
    >
      <CalendarDays size={17} aria-hidden="true" />
      Google Calendar
      {needsReconnect ? (
        <AlertTriangle
          size={14}
          className="text-amber-600"
          aria-label={t("phase.Reconnect")}
        />
      ) : value?.connected ? (
        <Check
          size={14}
          className="text-emerald-700"
          aria-label={t("connected")}
        />
      ) : null}
    </Link>
  );
}

/** Profile section for every timetable role; all authorizations and synchronization happen on the server. */
export function GoogleCalendarPanel() {
  const { user } = useAuth();
  const { t } = useTranslation("googleCalendar");
  const [params, setParams] = useSearchParams();
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [busy, setBusy] = useState<"connect" | "switch" | "disconnect" | null>(
    null,
  );
  const [error, setError] = useState<string | null>(() => {
    const result = params.get("googleCalendar");
    if (result === "account_in_use") return t("accountInUse");
    return result && result !== "connected" && result !== "cancelled"
      ? t("connectFailed")
      : null;
  });
  const handled = useRef(false);
  const queryClient = useQueryClient();
  const query = useCalendarStatus(true);
  const { refetch } = query;
  const value = query.data;
  const syncing = value?.phase === "Queued" || value?.phase === "Syncing";
  const needsReconnect = Boolean(
    value?.connected && value.phase === "Reconnect",
  );
  useEffect(() => {
    const result = params.get("googleCalendar");
    if (!result || handled.current || !user) return;
    handled.current = true;
    const next = new URLSearchParams(params);
    next.delete("googleCalendar");
    setParams(next, { replace: true });
    if (result === "cancelled") {
      toast.info(t("cancelled"), { id: "google-calendar-connect" });
      return;
    }
    if (result === "account_in_use") {
      toast.error(t("accountInUse"), { id: "google-calendar-connect" });
      return;
    }
    if (result !== "connected") {
      toast.error(t("connectFailed"), { id: "google-calendar-connect" });
      return;
    }
    void googleCalendarApi
      .status()
      .then((fresh) => {
        queryClient.setQueryData(["google-calendar", user.id], fresh);
        if (fresh.connected && fresh.phase !== "Reconnect") {
          setError(null);
          toast.success(t("connectedNotice"), {
            id: "google-calendar-connect",
          });
        } else {
          toast.error(t("connectFailed"), { id: "google-calendar-connect" });
        }
      })
      .catch(() => {
        toast.error(t("connectFailed"), { id: "google-calendar-connect" });
      });
  }, [params, setParams, t, queryClient, user]);

  async function run(action: "connect" | "switch" | "disconnect") {
    if (busy) return;
    setBusy(action);
    setError(null);
    try {
      if (action === "connect" || action === "switch") {
        const result = await googleCalendarApi.connect(action === "switch");
        const url = new URL(result.authorizationUrl);
        if (
          url.origin !== "https://accounts.google.com" ||
          url.pathname !== "/o/oauth2/v2/auth"
        )
          throw new Error("Invalid authorization destination");
        window.location.assign(result.authorizationUrl);
      } else {
        await googleCalendarApi.disconnect();
        await query.refetch();
        setConfirmDisconnect(false);
        toast.success(t("disconnectedNotice"), {
          id: "google-calendar-connect",
        });
      }
    } catch (e) {
      const code = normalizeApiError(e).code;
      const fresh = await refetch();
      if (
        code === "CALENDAR_ALREADY_CONNECTED" &&
        !fresh.isError &&
        fresh.data?.connected
      )
        return;
      setError(
        t(
          code === "CALENDAR_BUSY"
            ? "busyError"
            : code === "CALENDAR_RECONNECT"
              ? "reconnectError"
              : code === "CALENDAR_NOT_CONFIGURED"
                ? "unavailable"
                : "actionFailed",
        ),
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-labelledby="google-calendar-heading"
      className="space-y-4 rounded-2xl border border-line bg-white p-5 text-sm shadow-xs sm:p-6"
    >
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
          <CalendarDays size={20} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2
            id="google-calendar-heading"
            className="m-0 text-base font-bold text-ink"
          >
            Google Calendar
          </h2>
          <p className="mb-0 mt-1 max-w-2xl leading-6 text-ink-muted">
            {t("intro")}
          </p>
        </div>
      </div>
      <div
        className={
          needsReconnect
            ? "rounded-xl border border-amber-200 bg-amber-50/70 p-4"
            : "rounded-xl border border-line bg-surface-muted/60 p-4"
        }
        aria-live="polite"
      >
        {query.isPending ? (
          <p className="m-0 flex items-center gap-2 text-ink-muted">
            <Loader2
              size={16}
              className="animate-spin motion-reduce:animate-none"
              aria-hidden
            />
            {t("loading")}
          </p>
        ) : query.isError && !value ? (
          <div>
            <p className="m-0 text-ink-muted">{t("loadFailed")}</p>
            <Button
              className="mt-3"
              size="sm"
              variant="secondary"
              onClick={() => void query.refetch()}
            >
              {t("retry")}
            </Button>
          </div>
        ) : !value?.available ? (
          <p className="m-0 leading-6 text-ink-muted">{t("unavailable")}</p>
        ) : value.connected ? (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p
                  className={
                    needsReconnect
                      ? "m-0 flex items-center gap-1.5 font-semibold text-amber-900"
                      : "m-0 font-semibold text-ink"
                  }
                >
                  {needsReconnect && (
                    <AlertTriangle size={15} aria-hidden="true" />
                  )}
                  {needsReconnect ? t("phase.Reconnect") : t("connected")}
                </p>
                <p className="mb-0 mt-1 break-all text-ink-muted">
                  {value.email}
                </p>
              </div>
              {!needsReconnect && (
                <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-800">
                  {t(`phase.${value.phase}`)}
                </span>
              )}
            </div>
            {needsReconnect ? (
              <p className="mb-0 mt-3 leading-5 text-amber-900">
                {t("reconnectError")}
              </p>
            ) : (
              <>
                <dl className="mb-0 mt-4 space-y-2 border-t border-line pt-3 text-xs">
                  <div className="flex flex-wrap justify-between gap-2">
                    <dt className="text-ink-muted">{t("lastSync")}</dt>
                    <dd className="m-0 font-medium text-ink">
                      {value.lastSyncedAt
                        ? formatDateTime(value.lastSyncedAt)
                        : t("notSynced")}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">{t("eventCount")}</dt>
                    <dd className="m-0 font-medium tabular-nums text-ink">
                      {value.eventCount}
                    </dd>
                  </div>
                </dl>
                {value.phase === "Error" && (
                  <p className="mb-0 mt-3 leading-5 text-ink-muted">
                    {t("syncFailed")}
                  </p>
                )}
              </>
            )}
            {user?.role === "Mentor" && value.meetIssue && !needsReconnect && (
              <p className="mb-0 mt-3 text-xs leading-5 text-ink-muted">
                {t(
                  value.meetIssue === "UnsupportedAccount"
                    ? "meetUnsupported"
                    : "meetFailed",
                )}
              </p>
            )}
          </>
        ) : (
          <p className="m-0 text-ink-muted">{t("notConnected")}</p>
        )}
      </div>
      <ul className="m-0 space-y-2 pl-4 text-xs leading-5 text-ink-muted">
        <li>{t("scope")}</li>
        <li>{t("window")}</li>
        <li>{t("privacy")}</li>
        {user?.role === "Mentor" && <li>{t("mentorMeet")}</li>}
      </ul>
      {error && (
        <p
          role="alert"
          className="m-0 rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      {value?.available && !query.isError && (
        <div className="space-y-3 border-t border-line pt-4">
          {!value.connected || needsReconnect ? (
            <Button
              className="w-full sm:w-auto"
              disabled={Boolean(busy) || syncing}
              onClick={() => void run("connect")}
            >
              {busy === "connect"
                ? t("connecting")
                : needsReconnect
                  ? t("reconnect")
                  : t("connect")}
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <p
                role="status"
                className="m-0 flex items-center gap-2 text-xs leading-5 text-ink-muted"
              >
                {syncing && (
                  <Loader2
                    size={14}
                    className="animate-spin motion-reduce:animate-none"
                    aria-hidden
                  />
                )}
                {syncing ? t("syncing") : t("automatic")}
              </p>
              {value.calendarUrl && (
                <a
                  href={value.calendarUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line-dark bg-surface px-3 text-sm font-semibold text-brand-800 hover:bg-brand-50 focus-visible:outline-brand-600"
                >
                  {t("openCalendar")}
                  <ExternalLink size={14} aria-hidden />
                </a>
              )}
            </div>
          )}
          {value.connected &&
            (confirmDisconnect ? (
              <div className="rounded-xl border border-line p-3">
                <p className="m-0 text-xs leading-5 text-ink-muted">
                  {t("disconnectConfirm")}
                </p>
                <div className="mt-3 flex gap-2">
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={Boolean(busy)}
                    onClick={() => void run("disconnect")}
                  >
                    {busy === "disconnect"
                      ? t("disconnecting")
                      : t("confirmDisconnect")}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={Boolean(busy)}
                    onClick={() => setConfirmDisconnect(false)}
                  >
                    {t("cancel")}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  disabled={Boolean(busy) || syncing}
                  className="text-xs font-medium text-brand-700 underline underline-offset-4 hover:text-brand-800 disabled:opacity-50"
                  onClick={() => void run("switch")}
                >
                  {busy === "switch"
                    ? t("switchingAccount")
                    : t("switchAccount")}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  className="text-xs font-medium text-ink-muted underline underline-offset-4 hover:text-ink disabled:opacity-50"
                  onClick={() => setConfirmDisconnect(true)}
                >
                  {t("disconnect")}
                </button>
              </div>
            ))}
        </div>
      )}
    </section>
  );
}
