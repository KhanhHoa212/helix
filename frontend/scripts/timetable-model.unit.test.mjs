import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";

const source = await readFile(
  new URL("../src/features/sessions/timetableModel.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
});
const module = { exports: {} };
vm.runInNewContext(compiled.outputText, {
  module,
  exports: module.exports,
  require: createRequire(import.meta.url),
  URL,
});
const {
  buildTimetableRows,
  matchesSlot,
  hasOnlineMeeting,
  isOnlineSession,
  findSessionTimetableRow,
} = module.exports;
const slots = [
  { number: 1, startTime: "07:00:00", endTime: "09:00:00" },
  { number: 2, startTime: "14:00:00", endTime: "15:30:00" },
];

test("Rows follow configured count and exact durations, including empty school slots", () => {
  const rows = buildTimetableRows(slots, []);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].label, "Slot 2");
  assert.equal(rows[1].endTime, "15:30");
  assert.equal(buildTimetableRows([], []).length, 0);
});
test("Sessions keep actual times while rows follow shared periods without adding duplicate rows", () => {
  const legacy = {
    startTime: "07:15:00",
    endTime: "09:00:00",
    status: "Upcoming",
  };
  const rows = buildTimetableRows(slots, [legacy, legacy]);
  assert.equal(rows.length, 2);
  assert.equal(findSessionTimetableRow(legacy, rows).number, 1);
  assert.equal(legacy.startTime, "07:15:00");
  assert.equal(rows.filter((row) => row.number > 0).length, 2);
});

test("Same start time with different durations is displayed once and numbered chronologically", () => {
  const sessions = [
    { startTime: "19:00:00", endTime: "20:00:00", status: "Upcoming" },
    { startTime: "07:00:00", endTime: "09:00:00", status: "Upcoming" },
    { startTime: "19:00:00", endTime: "20:30:00", status: "Upcoming" },
  ];
  const rows = buildTimetableRows([], sessions);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].label, "Slot 1");
  assert.equal(rows[1].label, "Slot 2");
  assert.equal(rows[1].startTime, "19:00");
  assert.equal(rows[1].endTime, "20:30");
  assert.equal(
    findSessionTimetableRow(sessions[0], rows).key,
    findSessionTimetableRow(sessions[2], rows).key,
  );
  assert.equal(
    findSessionTimetableRow({ startTime: "12:00:00" }, rows),
    undefined,
  );
});
test("Cancelled sessions do not introduce rows, and seconds are not silently discarded", () => {
  assert.equal(
    buildTimetableRows(
      [],
      [{ startTime: "10:00", endTime: "11:00", status: "Cancelled" }],
    ).length,
    0,
  );
  assert.equal(matchesSlot(slots[0], "07:00:01", "09:00:00"), false);
  assert.equal(matchesSlot(slots[0], "07:00:00", "08:15:00"), false);
});

test("Online mode follows a valid meeting link and never depends on session status", () => {
  assert.equal(hasOnlineMeeting("https://meet.google.com/abc-defg-hij"), true);
  assert.equal(
    hasOnlineMeeting("  https://meet.google.com/abc-defg-hij  "),
    true,
  );
  for (const value of [
    null,
    undefined,
    "",
    "   ",
    "not a link",
    "javascript:alert(1)",
  ]) {
    assert.equal(hasOnlineMeeting(value), false);
  }
  assert.equal(
    isOnlineSession({ meetingLink: null, hasMeetingLink: true }),
    true,
  );
  assert.equal(
    isOnlineSession({
      meetingLink: "https://meet.google.com/abc-defg-hij",
      hasMeetingLink: false,
    }),
    true,
  );
  assert.equal(
    isOnlineSession({ meetingLink: null, hasMeetingLink: false }),
    false,
  );
});
