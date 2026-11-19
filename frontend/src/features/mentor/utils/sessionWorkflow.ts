import type { Session } from "@/features/sessions/types";

export function sessionPhase(
  session: Pick<Session, "status" | "sessionDate" | "startTime" | "endTime">,
  now = Date.now(),
): "before" | "during" | "after" {
  const instant = (time: string) =>
    Date.parse(`${session.sessionDate}T${time.slice(0, 5)}:00+07:00`);
  if (session.status === "Done" || instant(session.endTime) <= now)
    return "after";
  return instant(session.startTime) <= now ? "during" : "before";
}

/** Open the lesson relevant now, independently of API order or sidebar pagination. */
export function initialSession<
  T extends Pick<
    Session,
    "id" | "status" | "sessionDate" | "startTime" | "endTime"
  >,
>(sessions: readonly T[], now = Date.now()): T | undefined {
  const ordered = sessions
    .filter((session) => session.status !== "Cancelled")
    .sort(
      (a, b) =>
        a.sessionDate.localeCompare(b.sessionDate) ||
        a.startTime.localeCompare(b.startTime) ||
        a.id - b.id,
    );
  return (
    ordered.find((session) => sessionPhase(session, now) === "during") ??
    ordered.find((session) => sessionPhase(session, now) === "before") ??
    ordered.at(-1)
  );
}
