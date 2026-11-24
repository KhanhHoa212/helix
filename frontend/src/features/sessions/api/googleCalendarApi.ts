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
  connect: async () =>
    (
      await client.post<{ authorizationUrl: string }>(
        "/google-calendar/connect",
      )
    ).data,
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
