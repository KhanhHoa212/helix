import assert from "node:assert/strict";
import test from "node:test";
import {
  addMinutes,
  defaultWindow,
  quickStarts,
  scheduleStatus,
  shiftEnd,
} from "../src/features/maintenance/scheduleForm.ts";
import { formatRelative, noticeKey, noticeState } from "../src/features/maintenance/noticeState.ts";
import {
  formatVietnamTime,
  fromVietnamInput,
  toVietnamInput,
  vietnamWindowParts,
} from "../src/features/maintenance/vietnamTime.ts";

test("fromVietnamInput converts Vietnam time to UTC", () => {
  assert.equal(fromVietnamInput("2026-12-20", "22:00"), "2026-12-20T15:00:00.000Z");
  assert.equal(fromVietnamInput("2026-12-21", "06:30"), "2026-12-20T23:30:00.000Z");
});

test("toVietnamInput converts UTC to Vietnam date and time", () => {
  assert.deepEqual(toVietnamInput("2026-12-20T23:30:00Z"), { date: "2026-12-21", time: "06:30" });
});

test("formatVietnamTime returns HH:mm", () => {
  assert.equal(formatVietnamTime("2026-12-20T15:00:00Z"), "22:00");
});

test("vietnamWindowParts same day", () => {
  assert.deepEqual(
    vietnamWindowParts("2026-12-20T15:00:00Z", "2026-12-20T16:00:00Z"),
    { sameDay: true, startTime: "22:00", endTime: "23:00", startDate: "20/12", endDate: "20/12", startWeekday: 0, endWeekday: 0 },
  );
});

test("vietnamWindowParts different days", () => {
  assert.deepEqual(
    vietnamWindowParts("2026-12-20T15:00:00Z", "2026-12-21T01:00:00Z"),
    { sameDay: false, startTime: "22:00", endTime: "08:00", startDate: "20/12", endDate: "21/12", startWeekday: 0, endWeekday: 1 },
  );
});

test("vietnamWindowParts crossing midnight UTC to Vietnam", () => {
  assert.deepEqual(
    vietnamWindowParts("2026-12-20T17:30:00Z", "2026-12-20T18:00:00Z"),
    { sameDay: true, startTime: "00:30", endTime: "01:00", startDate: "21/12", endDate: "21/12", startWeekday: 1, endWeekday: 1 },
  );
});

const S = Date.UTC(2026, 11, 20, 15);
const E = S + 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const MIN = 60 * 1000;
const schedule = {
  startsAt: "2026-12-20T15:00:00Z",
  endsAt: "2026-12-20T16:00:00Z",
  message: null,
};

test("noticeKey joins start and end", () => {
  assert.equal(noticeKey(schedule), "2026-12-20T15:00:00Z|2026-12-20T16:00:00Z");
});

test("noticeState hidden without a schedule", () => {
  assert.equal(noticeState(null, S, null), "hidden");
});

test("noticeState hidden more than 48 hours before the start", () => {
  assert.equal(noticeState(schedule, S - 49 * HOUR, null), "hidden");
});

test("noticeState dismissible within 48 hours", () => {
  assert.equal(noticeState(schedule, S - 47 * HOUR, null), "dismissible");
});

test("noticeState hidden once dismissed", () => {
  assert.equal(noticeState(schedule, S - 47 * HOUR, noticeKey(schedule)), "hidden");
});

test("noticeState pinned 30 minutes before even if dismissed", () => {
  assert.equal(noticeState(schedule, S - 29 * MIN, noticeKey(schedule)), "pinned");
});

test("noticeState pinned during the window", () => {
  assert.equal(noticeState(schedule, S + 10 * MIN, null), "pinned");
});

test("noticeState hidden at the end", () => {
  assert.equal(noticeState(schedule, E, null), "hidden");
});

test("noticeState ignores a dismissal of another window", () => {
  assert.equal(
    noticeState(schedule, S - 2 * HOUR, "2026-12-01T15:00:00Z|2026-12-01T16:00:00Z"),
    "dismissible",
  );
});

test("formatRelative rounds minutes up", () => {
  assert.deepEqual(formatRelative(80 * 60000 + 30000), { hours: 1, minutes: 21 });
  assert.deepEqual(formatRelative(59000), { hours: 0, minutes: 1 });
  assert.deepEqual(formatRelative(0), { hours: 0, minutes: 0 });
});

const iso = (value) => new Date(value).toISOString();

test("defaultWindow picks tonight 22:00 Vietnam time or tomorrow", () => {
  assert.deepEqual(defaultWindow(Date.parse("2026-12-13T08:00:00Z")), {
    startIso: "2026-12-13T15:00:00.000Z",
    endIso: "2026-12-13T16:00:00.000Z",
  });
  assert.equal(
    defaultWindow(Date.parse("2026-12-13T14:45:00Z")).startIso,
    "2026-12-14T15:00:00.000Z",
  );
});

test("quickStarts rounds in30 up and disables a past 22:00", () => {
  const early = quickStarts(Date.parse("2026-12-13T08:02:00Z"));
  assert.equal(early[0].key, "in30");
  assert.equal(early[0].iso, "2026-12-13T08:35:00.000Z");
  assert.equal(early[1].key, "tonight22");
  assert.equal(early[1].disabled, false);
  assert.equal(early[2].iso, "2026-12-13T23:00:00.000Z");
  const late = quickStarts(Date.parse("2026-12-13T15:10:00Z"));
  assert.equal(late[1].disabled, true);
});

test("scheduleStatus covers its four states", () => {
  const now = Date.parse("2026-12-13T08:00:00Z");
  assert.equal(scheduleStatus({ startsAt: null, endsAt: null }, now), "none");
  assert.equal(scheduleStatus({ startsAt: iso(now + 6e4), endsAt: iso(now + 6e5) }, now), "upcoming");
  assert.equal(scheduleStatus({ startsAt: iso(now - 6e4), endsAt: iso(now + 6e5) }, now), "running");
  assert.equal(scheduleStatus({ startsAt: iso(now - 6e5), endsAt: iso(now - 6e4) }, now), "ended");
});

test("shiftEnd keeps the duration and addMinutes adds", () => {
  const prev = "2026-12-13T15:00:00.000Z";
  const end = addMinutes(prev, 90);
  assert.equal(end, "2026-12-13T16:30:00.000Z");
  assert.equal(shiftEnd(prev, "2026-12-14T01:00:00.000Z", end), "2026-12-14T02:30:00.000Z");
});

test("formatRelative keeps whole hours with zero minutes", () => {
  assert.deepEqual(formatRelative(60 * 60000), { hours: 1, minutes: 0 });
});
