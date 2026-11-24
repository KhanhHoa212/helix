# Google Calendar timetable synchronization

This integration copies HELIX lessons into a separate Google calendar named **HELIX**.
It does not read other calendars, invite attendees, or allow Google
edits to change the school timetable. Admin and Coordinator sync all sessions they can
view; Mentor syncs assigned sessions; Student syncs active enrolled classes. Hope School
Representative currently has no timetable and is not allowed to connect.

## Provisioning once per environment

1. In a Google Cloud project, enable **Google Calendar API** and configure the OAuth
   consent screen. A separate project/OAuth client can be used without changing HELIX's
   existing Google sign-in client.
2. Create/use a **Web application** OAuth client. Add the exact authorized redirect URI:
   - Local: `http://localhost:5250/api/google-calendar/callback`
   - Hosted: `https://<public-api-host>/api/google-calendar/callback`
   This is an **authorized redirect URI**, not an authorized JavaScript origin.
3. Request only `openid`, `email` and
   `https://www.googleapis.com/auth/calendar.app.created`. Add testers while the consent
   app is in Testing. Google can expire refresh tokens after seven days in Testing;
   production publishing and any verification requirements are managed in Google Cloud.
   For public access, use External / In production instead of maintaining a tester
   allowlist. Complete Branding with the real public home page and the public
   `/privacy.html` notice bundled in `frontend/public`; deploy and verify that URL
   without signing in before registering it. Do not use localhost or a placeholder
   policy URL. Check the actual scope classification and Verification Center in
   Google Cloud; publishing does not itself mean Google has verified the app.
4. Configure server secrets/environment (never VITE variables or committed credentials):

   ```text
   GoogleCalendar__Enabled=false
   GoogleCalendar__ClientId=<optional separate web client ID>
   GoogleCalendar__ClientSecret=<matching secret>
   GoogleCalendar__RedirectUri=http://localhost:5250/api/google-calendar/callback
   FrontendBaseUrl=http://localhost:5173
   ```

   If the Calendar client ID/secret are omitted, the existing `Google__ClientId` and
   `Google__ClientSecret` are used. Set both Calendar values together for a separate client.
   Outside localhost use HTTPS. Serve `/api` through the same origin as the frontend
   (as HELIX's existing production hosting/Vite proxy do) so the HttpOnly OAuth
   correlation cookie is not blocked as a third-party cookie.
5. Review the migration `20261124041741_AddGoogleCalendarConnections`, back up the database,
   and check the existing migration baseline before applying it through the team's normal
   deployment process. It creates only `google_calendar_connections`, adds a unique
   connection per user, enables RLS and revokes `PUBLIC`, `anon` and `authenticated`
   table access. The trusted backend SQL role must own/have access to the table.
6. Persist and back up the existing ASP.NET Core Data Protection key ring. All backend
   instances must share the same keys and application discriminator. Losing keys makes
   saved grants unreadable and requires users to reconnect. Do not rotate/remove the
   existing key ring casually; other HELIX features also use it.
7. Set `GoogleCalendar__Enabled=true` only after the preceding steps, then restart the
   backend. The Calendar worker defaults to `BackgroundJobs__Enabled`. To explicitly
   run only Calendar on a local test host, set `GoogleCalendar__WorkerEnabled=true`
   while keeping `BackgroundJobs__Enabled=false`. This does not enable email,
   attendance finalization or other workers. Set `Database__InitializeOnStartup=false`
   for this host; the Calendar worker never seeds or initializes the database.

When disabled or incompletely configured, the endpoint returns `Unavailable` without
querying the new table. The real connection button remains unavailable in the UI;
it does not simulate a successful connection.

## User flow

Every timetable role sees the same **Google Calendar** button. Connect redirects the
browser to Google's account chooser and consent screen, then returns to that role's
timetable. HELIX login remains separate: using a password to log into HELIX does not
prevent a user from connecting a Google account. Initial sync is queued after consent.

The modal shows the connected email, actual last completed synchronization, synchronized
event count and pending/error/reconnect states. There is no manual synchronization button.
Committed session, enrollment, class-name and user-scope changes enqueue connected
accounts through private PostgreSQL triggers. The worker checks every two seconds,
coalesces changes and retains a version marker so changes during a Google request
are not lost. Each worker still reconciles only the current actor's authorized sessions. **Disconnect** asks
for confirmation, revokes the grant and stops work. The Google calendar/events remain
as a snapshot. Reconnecting the same account reuses that calendar; a different Google
account receives its own calendar. Existing personal calendars are untouched.

## Synchronization and failure behavior

- Window: past 30 days through next 365 days, using Vietnam business dates. Rolling-window
  cleanup removes HELIX-owned events that leave this window, are cancelled/deleted or
  are no longer visible to the connected HELIX user.
- Timetable changes enqueue immediately after commit; the worker checks every two
  seconds. Google responses and queue depth affect delivery time, so this is near real
  time rather than a guaranteed instant update. A five-minute fallback reconciliation
  catches external edits and rolling-window changes.
- Events use `Asia/Ho_Chi_Minh`, explicit `+07:00`, and a 15-minute popup reminder.
  They contain the class/title/mentor and a role-specific HELIX link, not internal
  notes, recording links or student join links that HELIX hides before class.
- Stable per-connection/session event IDs prevent duplicate insertion after retries.
  Google event ETags and local payload hashes avoid unnecessary updates. Changes made
  directly on a HELIX-owned Google event are reconciled from HELIX on the next sync.
  Events not marked as owned by this connection are not removed.
- DB leases serialize connect/disconnect/sync across backend instances. Work has a
  two-minute deadline and three-minute lease. Progress is checkpointed every 25
  writes and on completion/failure. Stable IDs make replaying an interrupted checkpoint
  safe, without serializing a growing event map after every individual event.
- Expired/revoked grants and insufficient permissions require reconnecting; temporary
  failures retry in thirty seconds, rate limits in fifteen minutes. Idempotent Google
  event requests first use bounded exponential retry; quota-related 403 responses
  are treated like 429 rather than revoked permission. A deleted Google calendar
  requires reconnecting rather than silently creating calendars repeatedly.
- Pending OAuth state is short-lived, browser-bound and consumed once. The flow uses
  authorization code + S256 PKCE; refresh tokens/verifiers are protected server-side.
  Codes/tokens are never returned to JavaScript, placed in localStorage or logged by
  this integration. Do not enable proxy/access logging of callback query strings.

## Verification before enabling for the group

Automated tests cover role scoping, invariant Vietnam timestamps, deep links, stable
event IDs, conflict recovery, pagination, revoked grants, invalid callback correlation
and disabled configuration. These use synthetic data/HTTP responses; they do not prove
a live Google OAuth grant or live PostgreSQL execution.

After provisioning, test with a disposable Google account/calendar and a local/staging
database first: consent and decline; first sync; repeated sync; reschedule/cancel/delete
a lesson; transfer a student; change a mentor; remove Google access; disconnect/reconnect;
switch Google accounts; restart the API during a batch; and verify that unrelated
personal events remain unchanged. Confirm all four timetable roles and ensure the
backend hosts a persistent worker in the deployed environment.

Official references:
- https://developers.google.com/identity/protocols/oauth2/web-server
- https://developers.google.com/workspace/calendar/api/auth
- https://developers.google.com/workspace/calendar/api/v3/reference/events/insert

## Automatic Google Meet for mentors

A connected Mentor automatically requests a unique Meet for each assigned, upcoming
slot without an existing meeting link. The Google event has the slot's exact Vietnam
start/end timestamps. Google generates conference data asynchronously; HELIX polls
pending requests, then saves only a validated `https://meet.google.com/` link.

Existing links are preserved. Students, Admins and Coordinators do not create Meets.
The final database update rechecks the mentor, active account, session status and
schedule, and requires the meeting-link field to remain empty. A concurrent manual
edit or reassignment therefore wins. Changes to HELIX events use PATCH so existing
conference data is preserved. Deterministic conference request IDs prevent retries
from requesting a new meeting for the same event.

Calendar support is checked through `allowedConferenceSolutionTypes`. An account
without `hangoutsMeet` keeps its working timetable sync and sees a setup notice;
it must use a Google account that supports Meet or add a link manually. No attendee
invitations are sent. A scheduled start time does not prevent people using a Meet
outside that time; HELIX's existing student join-window rules remain authoritative.

Apply `20261124060507_AddGoogleCalendarRealtimeQueue` before starting this version.
The queue trigger function has a fixed search path and no browser-role EXECUTE grant;
no privileges on shared tables are expanded.
