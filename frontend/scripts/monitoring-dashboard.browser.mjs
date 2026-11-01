import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

// Synthetic transport fixtures only: exercise the real UI without production data/writes.
const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4181";
const output = path.join(root, "artifacts", "monitoring-dashboard");
const vite = spawn(
  process.execPath,
  [
    "./node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4181",
    "--strictPort",
  ],
  {
    cwd: root,
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: "ignore",
  },
);
const auditLanguage = process.env.HELIX_UI_LANGUAGE === "vi" ? "vi" : "en";
const labels = JSON.parse(
  await fs.readFile(
    path.join(root, "src/shared/i18n/locales/" + auditLanguage + ".json"),
    "utf8",
  ),
).monitoring.dashboard;
const requests = [];
const errors = [];
const stamp = "2026-10-03T05:00:00Z";
let browser;
let auditPage;
let failOverview = false;
let failAgenda = false;
let failIntake = false;
let empty = false;
let overviewRequests = 0;
let failMonitoring = false;
const attendance = {
  present: 8,
  late: 1,
  absent: 1,
  excused: 0,
  unrecorded: 2,
};
const work = { missing: 2, awaitingGrade: 3, unreleased: 1, returned: 4 };
const classOperation = {
  classId: 7,
  name: "Live Foundation 01",
  courseId: 1,
  courseName: "Live Foundations",
  programId: 1,
  programName: "Live Hope English",
  status: "InProgress",
  enrollmentSeats: 12,
  capacity: 30,
  mentorName: "Live Mentor",
  missingMentor: false,
  missingSchedule: true,
  missingPeriod: false,
  sessions: 5,
  upcomingSessions: 3,
  nonCancelledSessions: 5,
};
const overview = {
  asOfUtc: stamp,
  weekStart: "2026-09-28",
  weekEnd: "2026-10-04",
  activeProgramsCount: 3,
  draftProgramsCount: 1,
  operationalClassesCount: 14,
  assignedClassesCount: 12,
  classesNeedingSetupCount: 4,
  preparationClassesCount: 2,
  preparation: [
    {
      classId: 8,
      className: "Draft template",
      courseName: "Draft course",
      programName: "Draft plan",
      programStatus: "Draft",
      missingMentor: true,
      missingSchedule: true,
      missingPeriod: true,
    },
  ],
  sessionsThisWeek: 28,
  sessionsToday: 2,
  activeEnrollmentSeats: 186,
  weeklyActivity: [4, 6, 8, 5, 3, 2, 0].map((sessions, index) => ({
    date: new Date(Date.UTC(2026, 8, 28 + index)).toISOString().slice(0, 10),
    sessions,
  })),
  enrollmentByProgram: [{ name: "Live Hope English", seats: 186 }],
  programs: [
    {
      id: 1,
      name: "Live Hope English",
      enrolled: 186,
      capacity: 220,
      classes: 14,
    },
  ],
  attention: [
    {
      classId: 7,
      className: "Live Foundation 01",
      courseName: "Live Foundations",
      programName: "Live Hope English",
      programStatus: "Active",
      missingMentor: true,
      missingSchedule: false,
      missingPeriod: false,
    },
  ],
};
const pageOf = (items, pageSize) => ({
  items,
  pageNumber: 1,
  pageSize,
  totalCount: items.length,
  totalPages: items.length ? 1 : 0,
});
const fail = (route) =>
  route.fulfill({
    status: 503,
    json: {
      success: false,
      message: "Test data source temporarily unavailable",
      errors: [],
    },
  });

async function open(
  role = "Coordinator",
  width = 1440,
  routePath = "/coordinator",
) {
  const page = await browser.newPage({
    locale: "en-GB",
    viewport: { width, height: 1000 },
    reducedMotion: "reduce",
  });
  await page.addInitScript(
    (lang) => localStorage.setItem("helix.ui.language.v1", lang),
    auditLanguage,
  );
  await page.clock.setFixedTime(new Date(stamp));
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname;
    if (!endpoint.startsWith("/api/")) return route.continue();
    requests.push({ method: request.method(), url: request.url() });
    const monitoringPrefix =
      role === "HopeSchoolRepresentative"
        ? "/api/hopemonitoring"
        : "/api/coordinatordashboard";
    const q = new URL(request.url()).searchParams;
    if (endpoint === `${monitoringPrefix}/options`) {
      const kind = q.get("kind");
      let items =
        kind === "program"
          ? [
              { id: 1, name: "Live Hope English" },
              { id: 2, name: "Other live program" },
            ]
          : kind === "course"
            ? [{ id: 1, name: "Live Foundations" }]
            : [{ id: 7, name: "Live Foundation 01" }];
      if (q.get("selectedId"))
        items = items.filter((item) => item.id === Number(q.get("selectedId")));
      return route.fulfill({ json: pageOf(items, 20) });
    }
    const context = {
      mode: "PeriodLearning",
      evaluatedAtUtc: stamp,
      fromDate: "2026-08-10",
      toDate: "2026-10-03",
      timeZone: "Asia/Ho_Chi_Minh",
      rulesVersion: "monitoring-v2",
      includesCurrentDay: true,
    };
    if (endpoint === `${monitoringPrefix}/insights`)
      return route.fulfill({
        json: {
          context,
          attention:
            q.get("kind") === "attention"
              ? pageOf(
                  [
                    {
                      studentId: 12,
                      name: "Live Student",
                      classId: 7,
                      className: "Live Foundation 01",
                      courseName: "Live Foundations",
                      programName: "Live Hope English",
                      missingAssignments: 2,
                      lowResults: 2,
                      absences: 1,
                      absenceLimit: 3,
                    },
                  ],
                  20,
                )
              : null,
          attentionStudents: 1,
          evidence: ["teaching", "attention"].includes(q.get("kind"))
            ? null
            : {
                context,
                attendance,
                assignments: work,
                publishedMeanPercent: 64.5,
                publishedResults: 8,
                lowResults: 2,
                cumulativeAbsences: 1,
                absenceLimit: 3,
                attendanceRows:
                  q.get("kind") === "attendance"
                    ? pageOf(
                        [
                          {
                            sessionId: 41,
                            studentId: 12,
                            studentName: "Live Student",
                            classId: 7,
                            className: "Live Foundation 01",
                            title: "Speaking session",
                            date: "2026-10-01",
                            startTime: "17:00:00",
                            endTime: "18:00:00",
                            status: "Present",
                            legacyRecord: false,
                            recordedAt: stamp,
                          },
                        ],
                        20,
                      )
                    : null,
                assignmentRows:
                  q.get("kind") !== "attendance"
                    ? pageOf(
                        [
                          {
                            assignmentId: 51,
                            studentId: 12,
                            studentName: "Live Student",
                            classId: 7,
                            className: "Live Foundation 01",
                            title: "English writing task",
                            deadline: stamp,
                            submissionId: 61,
                            submittedAt: stamp,
                            status: "Returned",
                            returnedScorePercent: 64.5,
                            returnedFeedback: "Clear introduction.",
                          },
                        ],
                        20,
                      )
                    : null,
              },
          skills: [{ skill: "Writing", meanPercent: 64.5, samples: 8 }],
          mentors: pageOf(
            [
              {
                mentorId: 8,
                name: "Live Mentor",
                sessions: 8,
                completed: 6,
                scheduledMinutes: 720,
              },
            ],
            20,
          ),
          sessions: pageOf(
            [
              {
                sessionId: 41,
                classId: 7,
                className: "Live Foundation 01",
                mentorName: "Live Mentor",
                date: "2026-10-01",
                startTime: "17:00:00",
                endTime: "18:00:00",
              },
            ],
            20,
          ),
          endedSessions: 8,
          completedSessions: 6,
          scheduledMinutes: 720,
        },
      });
    if (endpoint === `${monitoringPrefix}/evidence`)
      return route.fulfill({
        json: {
          context,
          attendance,
          assignments: work,
          attendanceRows:
            q.get("kind") === "attendance"
              ? pageOf(
                  [
                    {
                      sessionId: 41,
                      studentId: 12,
                      studentName: "Live Student",
                      title: "Speaking session",
                      date: "2026-10-01",
                      startTime: "17:00:00",
                      endTime: "18:00:00",
                      status: "Present",
                      legacyRecord: false,
                      recordedAt: stamp,
                    },
                  ],
                  20,
                )
              : null,
          assignmentRows:
            q.get("kind") === "assignments"
              ? pageOf(
                  [
                    {
                      assignmentId: 51,
                      studentId: 12,
                      studentName: "Live Student",
                      title: "English writing task",
                      deadline: stamp,
                      submissionId: 61,
                      submittedAt: stamp,
                      status: "Returned",
                      returnedScorePercent: 80,
                      returnedFeedback: "Clear introduction.",
                    },
                  ],
                  20,
                )
              : null,
        },
      });
    if (endpoint === `${monitoringPrefix}/reports/limits`)
      return route.fulfill({
        json: {
          maxRows: 2000,
          maxEvidence: 20000,
          maxFileSizeBytes: 10485760,
          retentionHours: 24,
        },
      });
    if (
      endpoint === `${monitoringPrefix}/reports` ||
      endpoint.startsWith(`${monitoringPrefix}/reports/`)
    )
      return route.fulfill({
        json: {
          id: "89596c78-f497-46c3-9165-012345678901",
          context: { ...context, mode: "ReportSnapshot" },
          view: "students",
          language: "en",
          expiresAt: "2026-10-04T05:00:00Z",
          tables: [
            {
              key: "summary",
              en: "Summary",
              vi: "Summary",
              columns: [
                {
                  key: "students",
                  en: "Students",
                  vi: "Students",
                  type: "number",
                },
              ],
              rows: [[20]],
              totalCount: 1,
            },
          ],
        },
      });
    if (
      /^\/api\/(coordinatordashboard|hopemonitoring)\/(operations|learning|students)$/.test(
        endpoint,
      )
    ) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      if (failMonitoring) return fail(route);
      const query = new URL(request.url()).searchParams;
      const page = Number(query.get("pageNumber") || 1);
      const size = Number(query.get("pageSize") || 20);
      const scopedEmpty = empty || query.get("programId") === "2";
      const paged = (items) => ({
        ...pageOf(scopedEmpty ? [] : items, size),
        pageNumber: page,
        totalCount: scopedEmpty ? 0 : 21,
        totalPages: scopedEmpty ? 0 : Math.ceil(21 / size),
      });
      if (endpoint.endsWith("operations"))
        return route.fulfill({
          json: {
            asOfUtc: stamp,
            operationalClasses: scopedEmpty ? 0 : 14,
            inProgressClasses: 6,
            upcomingClasses: 8,
            teachingSetupCompleteCount: 10,
            inProgressMissingSetup: 1,
            upcomingMissingSetup: 3,
            inProgressSeats: 86,
            upcomingSeats: 100,
            attentionCounts: {
              All: 14,
              MissingSetup: 4,
              InProgressMissingSetup: 1,
              UpcomingMissingSetup: 3,
              MissingMentor: 2,
              MissingPeriod: 1,
              NoSessions: 3,
              Full: 0,
            },
            preparationClasses: 2,
            enrollmentSeats: scopedEmpty ? 0 : 186,
            uniqueStudents: scopedEmpty ? 0 : 160,
            capacity: scopedEmpty ? 0 : 220,
            mentorAssigned: 12,
            scheduleConfigured: 10,
            missingPeriod: 1,
            withoutSessions: 3,
            upcomingSessions: 20,
            completedSessions: 8,
            cancelledSessions: 2,
            classes: paged([
              {
                ...classOperation,
                name: page === 1 ? classOperation.name : "Live page two class",
              },
            ]),
            mentorLoad: scopedEmpty
              ? []
              : [
                  {
                    mentorId: 8,
                    name: "Live Mentor",
                    classes: 3,
                    enrollmentSeats: 70,
                  },
                ],
          },
        });
      const common = {
        asOfUtc: stamp,
        fromDate: "2026-08-10",
        toDate: "2026-10-03",
        attentionCounts: {
          All: 21,
          Absent: 1,
          Unrecorded: 1,
          MissingWork: 1,
          NoEvidence: 0,
          UnrecordedOpportunities: 2,
        },
        eligibilityNote:
          "Joining after a deadline does not create a missing assignment. Re-enrollment history may be incomplete.",
      };
      if (endpoint.endsWith("students"))
        return route.fulfill({
          json: {
            ...common,
            context,
            summary: {
              uniqueStudents: 20,
              studentClassRows: 21,
              recordedAbsences: 15,
              missingAssignments: 22,
              unrecordedAttendance: 8,
              studentsWithEvidence: 20,
              studentsWithoutEvidence: 0,
            },
            students: paged([
              {
                studentId: 12,
                name: "Live Student",
                classId: 7,
                className: "Live Foundation 01",
                courseName: "Live Foundations",
                programName: "Live Hope English",
                attendance,
                assignments: work,
              },
            ]),
          },
        });
      return route.fulfill({
        json: {
          ...common,
          context,
          dashboard: {
            scopeClasses: scopedEmpty ? 0 : 3,
            uniqueStudents: scopedEmpty ? 0 : 20,
            studentsWithEvidence: scopedEmpty ? 0 : 18,
            meanPercent: scopedEmpty ? null : 64.33333333333333,
            gradeSamples: scopedEmpty ? 0 : 8,
            gradedStudents: scopedEmpty ? 0 : 4,
            attentionStudents: scopedEmpty ? 0 : 1,
            attentionRows: scopedEmpty ? 0 : 1,
            attention: scopedEmpty
              ? []
              : [
                  {
                    studentId: 12,
                    name: "Live Student",
                    classId: 7,
                    className: "Live Foundation 01",
                    courseName: "Live Foundations",
                    programName: "Live Hope English",
                    missingAssignments: 2,
                    lowResults: 2,
                    absences: 1,
                    absenceLimit: 3,
                  },
                ],
            classGrades: scopedEmpty
              ? []
              : [{ classId: 7, meanPercent: 64.5, samples: 8 }],
            endedSessions: scopedEmpty ? 0 : 8,
            confirmedSessions: scopedEmpty ? 0 : 6,
          },
          queueAvailable: role !== "HopeSchoolRepresentative",
          attendance: scopedEmpty
            ? { present: 0, late: 0, absent: 0, excused: 0, unrecorded: 0 }
            : attendance,
          assignments: scopedEmpty
            ? { missing: 0, awaitingGrade: 0, unreleased: 0, returned: 0 }
            : work,
          trend: Array.from(
            { length: Number(query.get("weeks") || 8) },
            (_, index) => ({
              weekStart: new Date(Date.UTC(2026, 7, 10 + index * 7))
                .toISOString()
                .slice(0, 10),
              attendance,
              assignments: work,
            }),
          ),
          classes: paged([
            {
              classId: 7,
              enrollmentSeats: 12,
              capacity: 30,
              attentionStudents: 1,
              currentMentorName: "Live Mentor",
              name: "Live Foundation 01",
              courseName: "Live Foundations",
              programName: "Live Hope English",
              attendance,
              assignments: work,
            },
          ]),
          awaitingGrade: scopedEmpty ? 0 : 3,
          unreleased: scopedEmpty ? 0 : 1,
          mentorQueue: scopedEmpty
            ? []
            : [
                {
                  mentorId: 8,
                  name: "Live Mentor",
                  awaitingGrade: 3,
                  unreleased: 1,
                },
              ],
        },
      });
    }
    if (endpoint === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "preview-test-token",
          user: {
            id: 1,
            fullName: "Preview Coordinator",
            email: "preview@example.test",
            role,
            status: "Active",
          },
        },
      });
    if (endpoint === "/api/coordinatordashboard") {
      overviewRequests++;
      await new Promise((resolve) => setTimeout(resolve, 800));
      if (failOverview) return fail(route);
      return route.fulfill({
        json: empty
          ? {
              ...overview,
              activeProgramsCount: 0,
              draftProgramsCount: 0,
              operationalClassesCount: 0,
              assignedClassesCount: 0,
              classesNeedingSetupCount: 0,
              preparationClassesCount: 0,
              preparation: [],
              sessionsThisWeek: 0,
              sessionsToday: 0,
              activeEnrollmentSeats: 0,
              programs: [],
              attention: [],
              enrollmentByProgram: [],
              weeklyActivity: overview.weeklyActivity.map((item) => ({
                ...item,
                sessions: 0,
              })),
            }
          : overview,
      });
    }
    if (endpoint === "/api/sessions") {
      if (failAgenda) return fail(route);
      return route.fulfill({
        json: pageOf(
          empty
            ? []
            : [
                {
                  id: 11,
                  classId: 7,
                  className: "Live Foundation 01",
                  mentorId: 8,
                  mentorName: "Live Mentor",
                  sessionDate: "2026-10-03",
                  startTime: "18:00:00",
                  endTime: "19:30:00",
                  status: "Upcoming",
                  meetingLink: null,
                  createdAt: stamp,
                  updatedAt: stamp,
                },
              ],
          5,
        ),
      });
    }
    if (endpoint === "/api/student-imports") {
      if (failIntake) return fail(route);
      return route.fulfill({
        json: pageOf(
          empty
            ? []
            : [
                {
                  id: 9,
                  fileName: "Live intake.csv",
                  status: "Pending",
                  totalRecords: 12,
                  submittedById: 2,
                  submittedByName: "Live Representative",
                  createdAt: stamp,
                  updatedAt: stamp,
                },
              ],
          3,
        ),
      });
    }
    if (endpoint === "/api/programs/1")
      return route.fulfill({
        json: {
          id: 1,
          name: "Live Hope English",
          status: "Active",
          courses: [],
          coursesCount: 0,
          classesCount: 0,
          totalCapacity: 0,
          activeEnrollmentsCount: 0,
          upcomingSessionsCount: 0,
          classesMissingMentorCount: 0,
          classesMissingScheduleCount: 0,
          readinessIssues: [],
          createdAt: stamp,
          updatedAt: stamp,
        },
      });
    if (endpoint === "/api/programs")
      return route.fulfill({
        json: pageOf(
          [
            { id: 1, name: "Live Hope English", status: "Active" },
            { id: 2, name: "Other live program", status: "Active" },
          ],
          20,
        ),
      });
    if (endpoint === "/api/courses")
      return route.fulfill({
        json: pageOf(
          [
            {
              id: 1,
              name: "Live Foundations",
              programId: 1,
              programName: "Live Hope English",
              status: "Active",
              level: "Beginner",
              classesCount: 0,
              activeEnrollmentsCount: 0,
              totalCapacity: 0,
              upcomingSessionsCount: 0,
              totalSessionsCount: 0,
              classesMissingMentorCount: 0,
              classesMissingScheduleCount: 0,
              readinessIssues: [],
            },
          ],
          20,
        ),
      });
    if (endpoint.endsWith("/negotiate"))
      return route.fulfill({
        status: 503,
        body: "Hub disabled in browser audit",
      });
    return route.fulfill({ json: { count: 0, items: [] } });
  });
  await page.goto(`${origin}${routePath}`);
  return page;
}

async function assertNoOverflow(page) {
  await page.waitForTimeout(500);
  const overflow = await page.evaluate(() => ({
    width: innerWidth,
    scroll: document.documentElement.scrollWidth,
    items: [...document.querySelectorAll("main *")]
      .filter((e) => e.getBoundingClientRect().right > innerWidth + 1)
      .slice(0, 8)
      .map((e) => ({
        tag: e.tagName,
        cls: e.className?.baseVal ?? e.className,
        right: e.getBoundingClientRect().right,
      })),
  }));
  if (overflow.scroll > overflow.width + 1) console.log(overflow);

  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
    "Dashboard must not overflow laptop viewport",
  );
}

try {
  await fs.mkdir(output, { recursive: true });
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH ||
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  });
  const translations = JSON.parse(
    await fs.readFile(
      path.join(root, "src/shared/i18n/locales/" + auditLanguage + ".json"),
      "utf8",
    ),
  ).monitoring;
  for (const role of ["Coordinator", "HopeSchoolRepresentative"]) {
    const base =
      role === "Coordinator"
        ? "/coordinator/monitoring"
        : "/hope-school-rep/monitoring";
    const page = await open(role, 1440, base);
    auditPage = page;
    await page.getByText("Live Student", { exact: true }).waitFor();
    await page
      .getByText(auditLanguage === "vi" ? "64,33%" : "64.33%", { exact: true })
      .first()
      .waitFor();
    assert.equal(await page.getByText(/64[.,]333333/).count(), 0);
    assert.ok(
      requests.some(
        (r) => r.url.includes("/learning?") && r.url.includes("weeks=4"),
      ),
    );
    assert.equal(
      await page.getByRole("tab").count(),
      0,
      "Overview is not divided into tabs",
    );
    for (const [label, kind] of [
      [translations.attendanceRate, "attendance"],
      [translations.submittedWork, "assignments"],
      [labels.grades, "grades"],
      [labels.attention, "attention"],
    ]) {
      await page.getByRole("button", { name: label, exact: true }).click();
      await page
        .getByRole("dialog")
        .getByRole("heading", { name: translations.detail[kind], exact: true })
        .waitFor();
      await page
        .getByRole("dialog")
        .getByLabel(translations.detail.filter, { exact: true })
        .waitFor();
      await page.keyboard.press("Escape");
    }
    await page
      .getByText(translations.detail.openTeaching, { exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Live Mentor", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", {
        name: translations.detail.allMentors,
        exact: true,
      })
      .waitFor();
    assert.ok(
      requests.some(
        (r) => r.url.includes("/insights?") && r.url.includes("mentorId=8"),
      ),
    );
    const sessionEvidenceResponse = page.waitForResponse(
      (response) =>
        response.url().includes("/evidence?") &&
        response.url().includes("sessionId=41"),
    );
    await page
      .getByRole("dialog")
      .getByRole("button", { name: translations.inspect, exact: true })
      .click();
    await sessionEvidenceResponse;
    await page
      .getByRole("dialog")
      .getByText(translations.detail.sessionEvidence, { exact: false })
      .waitFor();
    assert.equal(
      await page
        .getByRole("dialog")
        .getByRole("button", {
          name: translations.assignmentEvidence,
          exact: true,
        })
        .count(),
      0,
    );
    assert.ok(
      requests.some(
        (r) =>
          r.url.includes("/evidence?") &&
          r.url.includes("sessionId=41") &&
          r.url.includes("classId=7"),
      ),
    );
    await assertNoOverflow(page);
    await page.screenshot({
      path: path.join(
        output,
        role + "-" + auditLanguage + "-session-evidence.png",
      ),
    });
    await page.setViewportSize({ width: 390, height: 900 });
    await assertNoOverflow(page);
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page
      .getByLabel(labels.tableSearch, { exact: true })
      .fill("Foundations");
    const searchedResponse = page.waitForResponse(
      (response) =>
        response.url().includes("/learning?") &&
        response.url().includes("search=Foundations"),
    );
    await page.getByLabel(labels.tableSearch, { exact: true }).press("Enter");
    await searchedResponse;
    await page.waitForURL(/search=Foundations/);
    await page.getByLabel(labels.tableSearch, { exact: true }).waitFor();
    assert.ok(
      requests.some(
        (r) =>
          r.url.includes("/learning?") && r.url.includes("search=Foundations"),
      ),
    );
    await page.getByLabel(labels.tableSearch, { exact: true }).fill("");
    await page.getByLabel(labels.tableSearch, { exact: true }).press("Enter");
    await page.waitForURL((url) => !url.searchParams.has("search"));
    await page.getByText("Live Student", { exact: true }).waitFor();
    await assertNoOverflow(page);
    await page.screenshot({
      path: path.join(output, role + "-" + auditLanguage + "-desktop.png"),
      fullPage: true,
    });
    await page
      .getByRole("button", {
        name: labels.inspectStudent.replace("{{name}}", "Live Student"),
      })
      .click();
    await page.getByRole("dialog").waitFor();
    assert.ok(
      requests.some(
        (r) =>
          r.url.includes("/evidence?") &&
          r.url.includes("studentId=12") &&
          r.url.includes("classId=7"),
      ),
    );
    await page.keyboard.press("Escape");
    await page
      .getByRole("link", { name: labels.allStudents, exact: true })
      .click();
    await page.waitForURL(/students/);
    assert.equal(new URL(page.url()).searchParams.get("problem"), "Attention");
    assert.equal(new URL(page.url()).searchParams.get("weeks"), "4");
    await page.getByRole("link", { name: labels.back, exact: true }).click();
    await page.getByText("Live Student", { exact: true }).waitFor();
    if (role !== "Coordinator")
      assert.equal(
        await page.locator('main a[href^="/coordinator/"]').count(),
        0,
      );
    for (const width of [768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await assertNoOverflow(page);
      await page.screenshot({
        path: path.join(
          output,
          role + "-" + auditLanguage + "-" + width + ".png",
        ),
        fullPage: true,
      });
    }
    await page.close();
  }
  empty = true;
  const page = await open("Coordinator", 1440, "/coordinator/monitoring");
  auditPage = page;
  await page.getByText(labels.noGrades, { exact: true }).waitFor();
  assert.equal(
    await page
      .getByText(labels.noAttention, {
        exact: true,
      })
      .count(),
    1,
  );
  await assertNoOverflow(page);
  await page.close();
  assert.deepEqual(errors, []);
  console.log(
    "Monitoring dashboard passed: four-week default, evidence scope, attention drilldown/back, role boundaries, empty state, desktop/tablet/mobile overflow.",
  );
} catch (error) {
  if (auditPage && !auditPage.isClosed()) {
    await auditPage.screenshot({
      path: path.join(output, "failure.png"),
      fullPage: true,
    });
    console.error({
      pageErrors: errors,
      pageText: (await auditPage.locator("body").innerText()).slice(0, 2200),
    });
  }
  throw error;
} finally {
  await browser?.close();
  vite.kill();
}
