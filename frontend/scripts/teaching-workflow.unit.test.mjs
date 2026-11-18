import assert from "node:assert/strict";
import test from "node:test";
import {
  initialSession,
  sessionPhase,
} from "../src/features/mentor/utils/sessionWorkflow.ts";
const session = {
  status: "Upcoming",
  sessionDate: "2026-11-20",
  startTime: "07:00:00",
  endTime: "09:00:00",
};
test("workflow phases use Vietnam time and change exactly at lesson boundaries", () => {
  assert.equal(
    sessionPhase(session, Date.parse("2026-11-19T23:59:59Z")),
    "before",
  );
  assert.equal(
    sessionPhase(session, Date.parse("2026-11-20T00:00:00Z")),
    "during",
  );
  assert.equal(
    sessionPhase(session, Date.parse("2026-11-20T01:59:59Z")),
    "during",
  );
  assert.equal(
    sessionPhase(session, Date.parse("2026-11-20T02:00:00Z")),
    "after",
  );
});

test("initial lesson prefers ongoing, then nearest upcoming, then the final ended lesson", () => {
  const rows = [
    { ...session, id: 4, sessionDate: "2026-11-24" },
    { ...session, id: 1, sessionDate: "2026-11-01", status: "Done" },
    { ...session, id: 3, sessionDate: "2026-11-20" },
    { ...session, id: 2, sessionDate: "2026-11-16" },
  ];
  assert.equal(initialSession(rows, Date.parse("2026-11-16T01:00Z"))?.id, 2);
  assert.equal(initialSession(rows, Date.parse("2026-11-16T02:00Z"))?.id, 3);
  assert.equal(initialSession(rows, Date.parse("2026-11-30T01:00Z"))?.id, 4);
  assert.equal(initialSession(rows, Date.parse("2026-10-30T01:00Z"))?.id, 2);
  assert.deepEqual(
    rows.map((row) => row.id),
    [4, 1, 3, 2],
  );
});

test("initial lesson ignores cancellations, handles empty lists and uses Vietnam time", () => {
  const rows = [
    { ...session, id: 1, status: "Cancelled" },
    { ...session, id: 2, sessionDate: "2026-11-21" },
  ];
  assert.equal(initialSession(rows, Date.parse("2026-11-19T23:59Z"))?.id, 2);
  assert.equal(initialSession([], Date.now()), undefined);
  assert.equal(
    initialSession([{ ...session, id: 1, status: "Cancelled" }], Date.now()),
    undefined,
  );
});
test("an ended Upcoming lesson and an explicitly completed lesson both show follow-up", () => {
  assert.equal(
    sessionPhase(session, Date.parse("2026-11-21T00:00:00Z")),
    "after",
  );
  assert.equal(
    sessionPhase(
      { ...session, status: "Done" },
      Date.parse("2026-11-19T00:00:00Z"),
    ),
    "after",
  );
});
