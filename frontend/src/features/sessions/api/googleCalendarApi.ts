import client from "@/shared/api/client";

export interface GoogleCalendarStatus {
  available: boolean;
  connected: boolean;
  phase:
    | "Unavailable"
    | "Disconnected"
    | "Queued"
    | "Syncing"
    | "Connected"
    | "Reconnect"
    | "Error";
  email: string | null;
  lastSyncedAt: string | null;
  eventCount: number;
  calendarUrl: string | null;
  meetIssue?: string | null;
}

export const googleCalendarApi = {
  status: async (signal?: AbortSignal) =>
    (
      await client.get<GoogleCalendarStatus>("/google-calendar/status", {
        signal,
      })
    ).data,
  connect: async (
    options?:
      | boolean
      | {
          switchAccount?: boolean;
          meetSessionId?: number;
          afterGoogleSignIn?: boolean;
        },
  ) => {
    const params: Record<string, boolean | number> = {};
    if (typeof options === "boolean") {
      if (options) params.switchAccount = true;
    } else if (options) {
      if (options.switchAccount) params.switchAccount = true;
      if (options.meetSessionId) params.meetSessionId = options.meetSessionId;
      if (options.afterGoogleSignIn) params.afterGoogleSignIn = true;
    }
    return (
      await client.post<{ authorizationUrl: string }>(
        "/google-calendar/connect",
        undefined,
        Object.keys(params).length > 0 ? { params } : undefined,
      )
    ).data;
  },
  sync: async () =>
    (await client.post<GoogleCalendarStatus>("/google-calendar/sync")).data,
  createSessionMeet: async (sessionId: number) =>
    (
      await client.post<{
        meetingLink: string | null;
        pending: boolean;
        issue?: string | null;
      }>(`/google-calendar/sessions/${sessionId}/meet`)
    ).data,
  disconnect: async () => client.delete("/google-calendar/connection"),
};
