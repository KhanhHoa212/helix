// Real routes with synthetic HTTP fixtures. This script never writes the project DB or cloud storage.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";

const root = join(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4210";
const output = join(root, "artifacts/teaching-completion");
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4210",
    "--strictPort",
  ],
  { cwd: root, stdio: "ignore" },
);
const version = "2026-11-02T01:00:00Z";
const paged = (items) => ({
  items,
  totalCount: items.length,
  pageNumber: 1,
  pageSize: 10,
  totalPages: 1,
});
let browser, lastPage;
try {
  await mkdir(output, { recursive: true });
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const width of [375, 768, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 950 },
      timezoneId: "America/Los_Angeles",
    });
    lastPage = page;
    page.setDefaultTimeout(15000);
    await page.addInitScript(() => {
      if (!localStorage.getItem("helix.ui.language.v1"))
        localStorage.setItem("helix.ui.language.v1", "en");
    });
    const errors = [],
      scheduleWrites = [],
      exportWrites = [],
      historyReads = [],
      responseWrites = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let role = "Mentor",
      failSchedule = true,
      failAnalytics = true,
      failHistory = true,
      failExport = true,
      failDownload = true;
    let exportPoll = 0,
      expired = false,
      wrongClass = false,
      exportFilters = {};
    const group = {
      id: 1,
      name: "Authored class name",
      courseId: 1,
      courseName: "English",
      mentorId: 1,
      status: "InProgress",
      capacity: 30,
      activeEnrollmentsCount: 2,
    };
    let assignment = {
      id: 10,
      classId: 1,
      className: group.name,
      title: "Authored writing task",
      instructions: "Keep this authored instruction.",
      skillAreaId: 1,
      skillAreaName: "Writing",
      deadline: "2030-12-31T16:59:00Z",
      maxScore: 10,
      status: "Draft",
      isPastDue: false,
      allowLateSubmission: false,
      latePenaltyPercent: 0,
      allowResubmission: true,
      maxResubmissionCount: 1,
      maxSubmissionFiles: 1,
      createdAt: version,
      updatedAt: version,
      hasInteractiveExercise: false,
      scheduledPublishAt: null,
      scheduleFailure: null,
    };
    const interactive = () => ({
      ...assignment,
      id: 20,
      title: "Authored listening task",
      hasInteractiveExercise: true,
      currentSubmission: null,
    });
    const submitted = () => ({
      ...assignment,
      currentSubmission: {
        id: 50,
        attemptNumber: 1,
        status: "Returned",
        updatedAt: version,
        files: [],
        currentGrade: {
          id: 70,
          score: 8,
          feedback: "Authored mentor feedback.",
          gradedAt: version,
        },
      },
    });
    await page.route("https://files.example.invalid/**", (route) =>
      route.fulfill({
        body: "Date,Student\r\n2026-11-02,Alice",
        headers: {
          "content-type": "text/csv",
          "content-disposition": "attachment; filename=attendance.csv",
        },
      }),
    );
    await page.route("**/api/**", async (route) => {
      const request = route.request(),
        url = new URL(request.url()),
        p = url.pathname;
      if (!p.startsWith("/api/")) return route.continue();
      if (p === "/api/auth/refresh")
        return route.fulfill({
          json: {
            isAuthenticated: true,
            accessToken: "fixture",
            user: {
              id: role === "Mentor" ? 1 : 2,
              role,
              status: "Active",
              fullName: "Review user",
              email: "review@example.invalid",
            },
          },
        });
      if (p === "/api/learningprofiles/me")
        return route.fulfill({ json: { isCompleted: true } });
      if (p === "/api/assessments/active") return route.fulfill({ json: [] });
      if (p === "/api/classes/1") return route.fulfill({ json: group });
      if (p === "/api/classes") return route.fulfill({ json: paged([group]) });
      if (p === "/api/assignments/options")
        return route.fulfill({
          json: {
            classes: [{ id: 1, name: group.name }],
            skillAreas: [{ id: 1, name: "Writing" }],
          },
        });
      if (p === "/api/assignments") {
        const id = Number(url.searchParams.get("assignmentId"));
        return route.fulfill({
          json: paged(
            id === 20
              ? [interactive()]
              : id === 10
                ? [role === "Student" ? submitted() : assignment]
                : role === "Student"
                  ? [submitted(), interactive()]
                  : [assignment],
          ),
        });
      }
      if (p === "/api/assignments/10/schedule") {
        const body = request.postDataJSON();
        scheduleWrites.push(body);
        assert.equal(body.expectedUpdatedAt, assignment.updatedAt);
        if (failSchedule)
          return route.fulfill({
            status: 503,
            json: { message: "Synthetic scheduling outage" },
          });
        assignment = {
          ...assignment,
          scheduledPublishAt: body.publishAt,
          updatedAt: "2026-11-02T02:00:00Z",
        };
        return route.fulfill({ json: assignment });
      }
      if (p === "/api/assignments/10/analytics") {
        if (failAnalytics)
          return route.fulfill({
            status: 503,
            json: { message: "Synthetic analytics outage" },
          });
        return route.fulfill({
          json: {
            assignmentId: 10,
            participants: 2,
            submitted: 1,
            missing: 1,
            pendingGrading: 0,
            gradedNotReturned: 0,
            returned: 1,
            scored: 1,
            averageScore: 8,
            lowestScore: 8,
            highestScore: 8,
            maxScore: 10,
            distribution: Array.from({ length: 10 }, (_, i) => ({
              fromPercent: i * 10,
              toPercent: (i + 1) * 10,
              count: i === 8 ? 1 : 0,
            })),
          },
        });
      }
      if (p === "/api/submissions" || p === "/api/submissions/missing")
        return route.fulfill({ json: paged([]) });
      if (p === "/api/attendance/classes/1/history") {
        historyReads.push(Object.fromEntries(url.searchParams));
        if (failHistory)
          return route.fulfill({
            status: 503,
            json: { message: "Synthetic history outage" },
          });
        return route.fulfill({
          json: paged([
            {
              id: 1,
              sessionId: 901,
              studentId: 2,
              studentName: "Authored student name",
              sessionDate: "2026-11-02",
              startTime: "07:00:00",
              endTime: "09:00:00",
              status: "Present",
              note: "Authored attendance note",
              recordedBy: "Review mentor",
              recordedAt: version,
            },
          ]),
        });
      }
      if (p === "/api/attendance/classes/1/exports") {
        const body = request.postDataJSON();
        exportWrites.push(body);
        if (failExport)
          return route.fulfill({
            status: 503,
            json: { message: "Synthetic export outage" },
          });
        exportFilters = body;
        exportPoll = 0;
        return route.fulfill({
          status: 202,
          json: {
            id: 80,
            classId: 1,
            status: "Queued",
            fromDate: body.fromDate,
            toDate: body.toDate,
            createdAt: version,
            isExpired: false,
          },
        });
      }
      if (p === "/api/attendance/exports/80") {
        exportPoll++;
        return route.fulfill({
          json: {
            id: 80,
            classId: wrongClass ? 2 : 1,
            status:
              exportPoll < 2
                ? "Queued"
                : exportPoll < 3
                  ? "Processing"
                  : "Ready",
            fromDate: exportFilters.fromDate,
            toDate: exportFilters.toDate,
            search: exportFilters.search,
            rowCount: 1,
            failureCode: null,
            createdAt: version,
            expiresAt: "2030-12-31T00:00:00Z",
            isExpired: expired,
          },
        });
      }
      if (p === "/api/attendance/exports/80/download")
        return failDownload
          ? route.fulfill({
              status: 503,
              json: { message: "Synthetic download outage" },
            })
          : route.fulfill({
              json: { url: "https://files.example.invalid/attendance.csv" },
            });
      if (p === "/api/assignments/20/exercise")
        return route.fulfill({
          json: {
            assignmentId: 20,
            title: "Authored listening task",
            instructions: "Authored exercise instruction.",
            deadline: assignment.deadline,
            acceptingAnswers: true,
            questions: [
              {
                id: "q1",
                kind: "SingleChoice",
                prompt: "Authored question text",
                context: "",
                points: 10,
                options: [
                  { id: "A", text: "Authored answer A" },
                  { id: "B", text: "Authored answer B" },
                ],
                hasImage: false,
              },
            ],
            imageUrls: {},
            answers: [],
            draftUpdatedAt: null,
            submissionId: null,
            submissionStatus: null,
            submissionUpdatedAt: null,
            serverNow: version,
            canWithdraw: false,
          },
        });
      if (p === "/api/assignments/20/exercise/response") {
        responseWrites.push(request.postDataJSON());
        return route.fulfill({ json: { updatedAt: version } });
      }
      if (p.endsWith("/attachments")) return route.fulfill({ json: [] });
      if (p === "/api/sessions") return route.fulfill({ json: paged([]) });
      if (p.includes("unread-count"))
        return route.fulfill({ json: { count: 0 } });
      return route.fulfill({ json: paged([]) });
    });

    await page.goto(origin + "/mentor/assignments");
    await page
      .getByRole("button", { name: "More options", exact: true })
      .click();
    await page
      .getByRole("menuitem", { name: "Schedule publication", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Schedule publication",
      exact: true,
    });
    await dialog
      .locator('input[type="datetime-local"]')
      .fill("2030-12-01T08:30");
    await dialog
      .getByRole("button", { name: "Save schedule", exact: true })
      .click();
    await dialog.getByRole("alert").waitFor();
    assert.equal(
      await dialog.locator('input[type="datetime-local"]').inputValue(),
      "2030-12-01T08:30",
    );
    failSchedule = false;
    await dialog
      .getByRole("button", { name: "Save schedule", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByText(/Scheduled for 01\/12\/2030 08:30/).waitFor();
    assert.equal(scheduleWrites.at(-1).publishAt, "2030-12-01T01:30:00.000Z");
    await page
      .getByRole("button", { name: "More options", exact: true })
      .click();
    await page
      .getByRole("menuitem", { name: "Schedule publication", exact: true })
      .click();
    await dialog
      .getByRole("button", { name: "Cancel schedule", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(scheduleWrites.at(-1).publishAt, null);

    assignment.status = "Published";
    await page.goto(origin + "/mentor/grading?classId=1&assignmentId=10");
    await page
      .getByRole("button", { name: "Assignment statistics", exact: true })
      .click();
    const analytics = page.getByRole("region", {
      name: "Assignment statistics",
      exact: true,
    });
    await analytics.getByRole("alert").waitFor();
    failAnalytics = false;
    await analytics
      .getByRole("button", { name: "Try again", exact: true })
      .click();
    await analytics
      .getByRole("heading", { name: "Score distribution", exact: true })
      .waitFor();
    assert.equal(await analytics.getByRole("progressbar").count(), 10);
    await page.screenshot({
      path: join(output, `analytics-${width}.png`),
      fullPage: true,
    });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );

    await page.goto(origin + "/mentor/classes/1/attendance-history");
    const history = page.getByRole("region", {
      name: "Attendance history",
      exact: true,
    });
    await history.getByRole("alert").waitFor();
    failHistory = false;
    await history
      .getByRole("button", { name: "Try again", exact: true })
      .click();
    await history.getByText("Authored student name", { exact: true }).waitFor();
    await history.getByLabel("To date", { exact: true }).fill("2026-11-03");
    await history.getByLabel("From date", { exact: true }).fill("2026-12-01");
    assert(
      await history
        .getByRole("button", { name: "Request CSV export", exact: true })
        .isDisabled(),
    );
    await history.getByLabel("From date", { exact: true }).fill("2026-10-01");
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/history?") && r.url().includes("search=Alice"),
      ),
      history.getByLabel("Search student name", { exact: true }).fill("Alice"),
    ]);
    assert(
      historyReads.some(
        (x) =>
          x.fromDate === "2026-10-01" &&
          x.toDate === "2026-11-03" &&
          x.search === "Alice",
      ),
    );
    await history
      .getByRole("button", { name: "Request CSV export", exact: true })
      .click();
    await history
      .getByText("Synthetic export outage", { exact: true })
      .waitFor();
    failExport = false;
    await history
      .getByRole("button", { name: "Request CSV export", exact: true })
      .click();
    await history
      .getByRole("button", { name: "Download CSV", exact: true })
      .waitFor();
    assert.equal(exportWrites[0].requestKey, exportWrites[1].requestKey);
    assert.equal(new URL(page.url()).searchParams.get("exportId"), "80");
    await page.reload();
    await history
      .getByRole("button", { name: "Download CSV", exact: true })
      .waitFor();
    await history
      .getByRole("button", { name: "Download CSV", exact: true })
      .click();
    await history
      .getByText("Synthetic download outage", { exact: true })
      .waitFor();
    failDownload = false;
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      history
        .getByRole("button", { name: "Download CSV", exact: true })
        .click(),
    ]);
    await download.saveAs(join(output, `attendance-${width}.csv`));
    assert.equal(await download.failure(), null);
    await page.screenshot({
      path: join(output, `history-${width}.png`),
      fullPage: true,
    });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    expired = true;
    await page.reload();
    await history
      .getByText("This export has expired. Request a new file.", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await history
        .getByRole("button", { name: "Download CSV", exact: true })
        .count(),
      0,
    );
    wrongClass = true;
    await page.reload();
    await history
      .getByText(
        "This export belongs to another class. Open its original notification.",
        { exact: true },
      )
      .waitFor();

    role = "Student";
    await page.reload(); // Refresh the synthetic account before crossing role routes.
    await page.goto(origin + "/student/assignments?classId=1");
    await page
      .getByRole("heading", {
        name: "Assignments & interactive exercises",
        exact: true,
      })
      .waitFor();
    await page
      .getByRole("button", { name: "Choose language", exact: true })
      .click();
    await page
      .getByRole("menuitemradio", { name: "Tiếng Việt", exact: true })
      .press("Enter");
    await page
      .getByRole("heading", {
        name: "Bài tập và luyện tập tương tác",
        exact: true,
      })
      .waitFor();
    await page.getByPlaceholder("Tìm bài tập...").waitFor();
    await page
      .getByText("Authored writing task", { exact: true })
      .first()
      .waitFor();
    await page.goto(origin + "/student/assignments/10");
    await page.getByText("Hướng dẫn làm bài", { exact: true }).waitFor();
    await page
      .getByText("Keep this authored instruction.", { exact: true })
      .waitFor();
    await page
      .getByText("Authored mentor feedback.", { exact: false })
      .waitFor();
    await page.goto(origin + "/student/assignments/20/exercise");
    await page.getByRole("button", { name: "Lưu nháp", exact: true }).waitFor();
    await page.getByText("Authored question text", { exact: true }).waitFor();
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/exercise/response")),
      page.getByRole("radio").first().check(),
    ]);
    await page.getByText("Đã lưu nháp", { exact: true }).waitFor();
    assert.deepEqual(responseWrites.at(-1).answers, [
      { questionId: "q1", value: "A" },
    ]);
    await page
      .getByRole("button", { name: "Chọn ngôn ngữ", exact: true })
      .click();
    await page
      .getByRole("menuitemradio", { name: "English", exact: true })
      .press("Enter");
    await page.getByText("Draft saved", { exact: true }).waitFor();
    await page.screenshot({
      path: join(output, `exercise-${width}.png`),
      fullPage: true,
    });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${width}: schedule retry/Vietnam time/cancel; analytics retry; attendance filters, export idempotency, polling, reload, download retry, expiration and class guard; Student EN/VI keeps authored content and answer IDs, including saved status.`,
    );
    await page.close();
  }
} catch (error) {
  if (lastPage && !lastPage.isClosed()) {
    console.log((await lastPage.locator("body").innerText()).slice(-10000));
    await lastPage
      .screenshot({
        path: join(output, "failure.png"),
        fullPage: true,
        timeout: 5000,
      })
      .catch(() => {});
  }
  throw error;
} finally {
  await browser?.close();
  server.kill();
}
