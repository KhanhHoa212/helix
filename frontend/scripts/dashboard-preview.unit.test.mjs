import assert from "node:assert/strict";
import test from "node:test";
import {
  attendanceTotals,
  assignmentTotal,
  readMonitoringScope,
} from "../src/features/monitoring/types.ts";
import {
  aggregateWeeks,
  comparisonRows,
  percentage,
  sampleClasses,
  sampleSupport,
  selectSampleClasses,
  vietnamDate,
} from "./fixtures/dashboardSampleData.ts";

test("LiveAttendance_UnknownRecords_DoNotBecomeAbsence", () => {
  const value = attendanceTotals({
    present: 8,
    late: 1,
    absent: 1,
    excused: 0,
    unrecorded: 2,
  });
  assert.deepEqual(value, { recorded: 10, attended: 9, expected: 12 });
  assert.equal(percentage(value.attended, value.recorded), 90);
  assert.equal(percentage(0, 0), null);
});
test("LiveAssignments_ExclusiveStates_FormCorrectDenominator", () => {
  assert.equal(
    assignmentTotal({
      missing: 2,
      awaitingGrade: 3,
      unreleased: 1,
      returned: 4,
    }),
    10,
  );
});
test("LiveScope_InvalidAndSampleParams_DoNotLeakToLiveRequest", () => {
  assert.deepEqual(
    readMonitoringScope(
      new URLSearchParams(
        "programId=-1&courseId=NaN&weeks=3&page=0&pageSize=999&sampleProgram=Hope",
      ),
    ),
    {
      programId: undefined,
      courseId: undefined,
      classId: undefined,
      studentId: undefined,
      fromDate: undefined,
      toDate: undefined,
      search: undefined,
      problem: undefined,
      sort: undefined,
      weeks: 8,
      pageNumber: 1,
      pageSize: 20,
    },
  );
  assert.deepEqual(
    readMonitoringScope(
      new URLSearchParams("programId=1&courseId=2&weeks=4&page=3&pageSize=50"),
    ),
    {
      programId: 1,
      courseId: 2,
      classId: undefined,
      studentId: undefined,
      fromDate: undefined,
      toDate: undefined,
      search: undefined,
      problem: undefined,
      sort: undefined,
      weeks: 4,
      pageNumber: 3,
      pageSize: 50,
    },
  );
});

test("SampleCohort_EveryWeek_StatesPartitionOpportunities", () => {
  for (const item of sampleClasses) {
    assert.ok(item.id.startsWith("sample-"));
    assert.ok(item.enrolled <= item.capacity);
    assert.equal(
      Object.values(item.risk).reduce((sum, count) => sum + count, 0),
      item.enrolled,
    );
    for (const week of item.weeks) {
      assert.equal(
        week.present + week.late + week.absent + week.excused + week.unrecorded,
        item.enrolled * 2,
      );
      assert.equal(
        week.missing + week.submitted + week.graded + week.returned,
        item.enrolled,
      );
      for (const value of Object.values(week).filter(
        (value) => typeof value === "number",
      ))
        assert.ok(value >= 0);
    }
  }
  for (const student of sampleSupport)
    assert.ok(sampleClasses.some((item) => item.id === student.classId));
});

test("SampleScope_ProgramAndCourse_OnlyIncludesMatchingClasses", () => {
  const scoped = selectSampleClasses("Hope English", "Foundations");
  assert.equal(scoped.length, 2);
  assert.ok(
    scoped.every(
      (item) =>
        item.program === "Hope English" && item.course === "Foundations",
    ),
  );
  assert.deepEqual(selectSampleClasses("Hope English", "Reading"), []);
  assert.equal(selectSampleClasses("", "").length, 8);
});

test("Attendance_Unrecorded_IsNotCountedAsAbsent", () => {
  const [week] = aggregateWeeks([sampleClasses[7]], 1);
  const recorded = week.present + week.late + week.absent + week.excused;
  assert.equal(week.attendance, percentage(week.present + week.late, recorded));
  assert.equal(week.coverage, percentage(recorded, recorded + week.unrecorded));
  assert.notEqual(
    week.attendance,
    percentage(week.present + week.late, recorded + week.unrecorded),
  );
});

test("Aggregates_PeriodAndGrouping_KeepWeightedDenominators", () => {
  const classRows = comparisonRows(sampleClasses, "Class", 4);
  const programRows = comparisonRows(sampleClasses, "Program", 4);
  assert.equal(aggregateWeeks(sampleClasses, 4).length, 4);
  assert.equal(aggregateWeeks(sampleClasses, 8).length, 8);
  assert.equal(programRows.length, 2);
  assert.equal(
    classRows.reduce((sum, row) => sum + row.enrolled, 0),
    programRows.reduce((sum, row) => sum + row.enrolled, 0),
  );
  assert.equal(
    classRows.reduce((sum, row) => sum + row.grading, 0),
    programRows.reduce((sum, row) => sum + row.grading, 0),
  );
  const group = selectSampleClasses("Hope English", "");
  const totals = aggregateWeeks(group, 4);
  const denominator = totals.reduce(
    (sum, item) => sum + item.present + item.late + item.absent + item.excused,
    0,
  );
  const numerator = totals.reduce(
    (sum, item) => sum + item.present + item.late,
    0,
  );
  assert.equal(
    programRows.find((row) => row.name === "Hope English").attendance,
    percentage(numerator, denominator),
  );
});

test("Percentage_NoEvidence_PreservesUnknownInsteadOfZero", () => {
  assert.equal(percentage(0, 0), null);
  assert.equal(percentage(0, 20), 0);
  assert.equal(aggregateWeeks([], 4)[0].attendance, null);
  assert.equal(sampleClasses[7].health, null);
});

test("VietnamDate_UtcBoundary_UsesVietnamCalendarDay", () => {
  assert.equal(vietnamDate(new Date("2026-10-02T17:30:00Z")), "2026-10-03");
  assert.equal(vietnamDate(new Date("2026-10-02T16:59:00Z")), "2026-10-02");
});

test("LearningToStudents_PreservesScopeAndPeriod_DropsSourcePageAndReport", async () => {
  const { monitoringStudentsUrl } = await import(
    "../src/features/monitoring/navigation.ts"
  );
  const params = new URLSearchParams(
    "programId=1&courseId=2&fromDate=2026-10-01&toDate=2026-10-28&problem=MissingWork&page=4&sort=name&search=test&report=old&studentId=3",
  );
  for (const hope of [false, true]) {
    const url = new URL(monitoringStudentsUrl(hope, params, 7), "http://test");
    assert.equal(
      url.pathname,
      `${hope ? "/hope-school-rep" : "/coordinator"}/monitoring/students`,
    );
    for (const key of [
      "programId",
      "courseId",
      "fromDate",
      "toDate",
      "problem",
    ])
      assert.equal(url.searchParams.get(key), params.get(key));
    assert.equal(url.searchParams.get("classId"), "7");
    for (const key of ["page", "sort", "search", "report", "studentId"])
      assert.equal(url.searchParams.has(key), false);
  }
  assert.equal(params.get("page"), "4");
});

test("MonitoringRange_PreservesYearsAndVietnamCalendarDates", async () => {
  const { dateRangeLabels } = await import(
    "../src/features/monitoring/format.ts"
  );
  const across = dateRangeLabels("2025-12-29", "2026-01-02");
  assert.match(across.from, /2025/);
  assert.match(across.to, /2026/);
  const within = dateRangeLabels("2026-10-01", "2026-10-29", "vi-VN");
  assert.match(within.to, /2026/);
  assert.match(within.from, /1/);
});
