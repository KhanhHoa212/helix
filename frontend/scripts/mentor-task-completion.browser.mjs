// Real routed UI, synthetic HTTP only. No database or storage writes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";

const root = join(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4209";
const output = join(root, "artifacts/mentor-task-completion");
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4209",
    "--strictPort",
  ],
  { cwd: root, stdio: "ignore" },
);
let browser;
let lastPage;
const version = "2026-11-02T01:00:00Z";
const paged = (items, total = items.length, size = 10) => ({
  items,
  totalCount: total,
  pageNumber: 1,
  pageSize: size,
  totalPages: Math.ceil(total / size),
});
const assignment = (id) => ({
  id,
  classId: 1,
  className: "Review class",
  title: id === 101 ? "Needle 101" : `Coursework ${id}`,
  instructions: "Read and answer.",
  skillAreaId: 1,
  skillAreaName: "Writing",
  deadline: "2030-11-01T10:00:00Z",
  maxScore: 10,
  status: "Published",
  isPastDue: false,
  allowLateSubmission: false,
  latePenaltyPercent: 0,
  allowResubmission: false,
  maxResubmissionCount: 0,
  maxSubmissionFiles: 1,
  updatedAt: version,
  hasInteractiveExercise: false,
});
try {
  await mkdir(output, { recursive: true });
  for (let n = 0; n < 80; n++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const width of [375, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 950 } });
    lastPage = page;
    page.setDefaultTimeout(15000);
    await page.addInitScript(
      () =>
        !localStorage.getItem("helix.ui.language.v1") &&
        localStorage.setItem("helix.ui.language.v1", "en"),
    );
    let role = "Student",
      failAssignments = false,
      material = {
        id: 10,
        title: "Listening handout",
        fileType: "Pdf",
        skillAreaId: 1,
        skillAreaName: "Listening",
        level: "All",
        uploadedBy: 2,
        createdAt: version,
        updatedAt: version,
        isArchived: false,
      },
      failEdit = true,
      failComment = true,
      failAttendance = true,
      commentWrites = 0;
    const errors = [],
      assignmentRequests = [],
      comments = [],
      submissionRequests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/api/**", async (route) => {
      const request = route.request(),
        url = new URL(request.url()),
        p = url.pathname;
      if (!p.startsWith("/api/")) return route.continue();
      if (p === "/api/auth/refresh")
        return route.fulfill({
          json: {
            isAuthenticated: true,
            accessToken: "mock",
            user: {
              id: 2,
              role,
              fullName: "Review user",
              email: "review@example.invalid",
              status: "Active",
            },
          },
        });
      if (/^\/api\/attendance\/sessions\/\d+$/.test(p))
        return route.fulfill(
          failAttendance
            ? { status: 503, json: { message: "Synthetic attendance outage" } }
            : { json: paged([]) },
        );
      if (p === "/api/learningprofiles/me")
        return route.fulfill({ json: { isCompleted: true } });
      if (p === "/api/assessments/active") return route.fulfill({ json: [] });
      if (p === "/api/assignments") {
        if (url.searchParams.has("assignmentId"))
          return route.fulfill({
            json: paged([
              {
                ...assignment(10),
                currentSubmission: {
                  id: 20,
                  attemptNumber: 1,
                  status: "Returned",
                  updatedAt: version,
                  files: [],
                  currentGrade: {
                    id: 30,
                    score: 8,
                    feedback: "Good work",
                    gradedAt: version,
                  },
                },
              },
            ]),
          });
        if (url.searchParams.has("sessionId"))
          return route.fulfill({ json: paged([]) });
        assignmentRequests.push(Object.fromEntries(url.searchParams));
        if (failAssignments)
          return route.fulfill({
            status: 503,
            json: { message: "Synthetic list outage" },
          });
        const number = Number(url.searchParams.get("pageNumber") || 1);
        return route.fulfill({
          json: {
            ...paged(
              number === 1
                ? Array.from({ length: 100 }, (_, i) => assignment(i + 1))
                : [assignment(101)],
              101,
              100,
            ),
            pageNumber: number,
          },
        });
      }
      if (p.endsWith("/attachments")) return route.fulfill({ json: [] });
      if (p === "/api/sessions") return route.fulfill({ json: paged([]) });
      if (p === "/api/sessions/30")
        return route.fulfill({
          json: {
            id: 30,
            classId: 1,
            className: "Review class",
            mentorId: 3,
            mentorName: "Review mentor",
            sessionDate: "2030-11-01",
            startTime: "07:00:00",
            endTime: "09:00:00",
            status: "Upcoming",
            createdAt: version,
            updatedAt: version,
          },
        });
      if (p === "/api/sessions/30/materials")
        return route.fulfill({
          json: [
            {
              material: { ...material, title: "Before PDF" },
              displayOrder: 1,
              attachedAt: version,
              isPostSession: false,
            },
            {
              material: {
                ...material,
                id: 11,
                title: "After Word",
                fileType: "Docx",
              },
              displayOrder: 2,
              attachedAt: version,
              isPostSession: true,
            },
          ],
        });
      if (p === "/api/lookups/skill-areas" || p === "/api/skillareas")
        return route.fulfill({ json: [{ id: 1, name: "Listening" }] });
      if (p === "/api/materiallibrary") {
        const archived = url.searchParams.get("archived") === "true";
        return route.fulfill({
          json: {
            breadcrumbs: [],
            folders: paged([]),
            files: paged(
              material.isArchived === archived ? [material] : [],
              material.isArchived === archived ? 1 : 0,
              20,
            ),
          },
        });
      }
      if (p === "/api/materials/10" && request.method() === "PUT") {
        if (failEdit) {
          material = { ...material, updatedAt: "2026-11-02T02:00:00Z" };
          return route.fulfill({
            status: 409,
            json: { message: "Synthetic material conflict" },
          });
        }
        assert(
          request.postDataBuffer().includes(Buffer.from(material.updatedAt)),
          "retry must use the refreshed version",
        );
        assert(
          request.postDataBuffer().includes(Buffer.from("Revised handout")),
        );
        assert(
          request.postDataBuffer().includes(Buffer.from("ExpectedUpdatedAt")),
        );
        material = { ...material, title: "Revised handout" };
        return route.fulfill({ status: 204 });
      }
      if (p === "/api/materials/10/archive") {
        material.isArchived = request.postDataJSON().archived;
        return route.fulfill({ status: 204 });
      }
      if (p === "/api/grades/submissions/20/comments") {
        if (request.method() === "POST") {
          commentWrites++;
          if (failComment)
            return route.fulfill({
              status: 503,
              json: { message: "Synthetic comment outage" },
            });
          const comment = {
            id: 1,
            userId: 2,
            authorName: "Review user",
            authorRole: "Student",
            text: request.postDataJSON().text,
            createdAt: version,
          };
          comments.push(comment);
          return route.fulfill({ json: comment });
        }
        return route.fulfill({ json: paged(comments) });
      }
      if (p === "/api/submissions/missing") {
        submissionRequests.push({
          path: p,
          ...Object.fromEntries(url.searchParams),
        });
        return route.fulfill({
          json: paged([{ studentId: 3, studentName: "Missing Student" }]),
        });
      }
      if (p === "/api/submissions") {
        submissionRequests.push({
          path: p,
          ...Object.fromEntries(url.searchParams),
        });
        return route.fulfill({ json: paged([]) });
      }
      if (p.includes("unread-count"))
        return route.fulfill({ json: { count: 0 } });
      return route.fulfill({ json: paged([]) });
    });
    await page.goto(origin + "/student/assignments?classId=1");
    await page.getByPlaceholder("Search assignments...").fill("Needle 101");
    await page.getByText("Needle 101", { exact: true }).waitFor();
    assert(assignmentRequests.some((x) => x.pageNumber === "2"));
    failAssignments = true;
    await page.reload();
    await page.locator("main [role=alert]").waitFor();
    assert.equal(
      await page
        .getByText("No assignments in this class yet", { exact: true })
        .count(),
      0,
    );
    failAssignments = false;
    await page.locator("main [role=alert]").getByRole("button").click();
    await page.getByPlaceholder("Search assignments...").waitFor();

    role = "Mentor";
    await page.goto(origin + "/mentor/materials");
    await page
      .getByRole("button", {
        name: "Actions for Listening handout",
        exact: true,
      })
      .click();
    await page
      .getByRole("menuitem", { name: "Edit material", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Edit material",
      exact: true,
    });
    await dialog.getByRole("textbox").first().fill("Revised handout");
    await dialog
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await dialog.locator("[role=alert]").waitFor();
    assert.equal(
      await dialog.getByRole("textbox").first().inputValue(),
      "Revised handout",
    );
    const rect = await dialog.boundingBox();
    assert(
      rect.x >= 0 &&
        rect.x + rect.width <= width + 1 &&
        rect.y >= 0 &&
        rect.y + rect.height <= 951,
    );
    await page.screenshot({
      path: join(output, `material-edit-${width}.png`),
      fullPage: true,
    });
    await dialog
      .getByRole("button", { name: "Close and refresh the list", exact: true })
      .click();
    const discardMaterial = page.getByRole("dialog", {
      name: "Discard material changes?",
      exact: true,
    });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/materiallibrary")),
      discardMaterial
        .getByRole("button", { name: "Discard changes", exact: true })
        .click(),
    ]);
    await page
      .getByRole("button", {
        name: "Actions for Listening handout",
        exact: true,
      })
      .click();
    await page
      .getByRole("menuitem", { name: "Edit material", exact: true })
      .click();
    await dialog.getByRole("textbox").first().fill("Revised handout");
    failEdit = false;
    await dialog
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    await page
      .getByRole("button", { name: "Actions for Revised handout", exact: true })
      .click();
    await page
      .getByRole("menuitem", { name: "Archive material", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Archive material", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Actions for Revised handout", exact: true })
      .waitFor({ state: "hidden" });
    await page
      .getByLabel("Library status", { exact: true })
      .selectOption("true");
    await page
      .getByRole("button", { name: "Actions for Revised handout", exact: true })
      .click();
    await page
      .getByRole("menuitem", { name: "Restore material", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Restore material", exact: true })
      .click();
    await page
      .getByLabel("Library status", { exact: true })
      .selectOption("false");
    await page.getByText("Revised handout", { exact: true }).waitFor();

    await page.goto(origin + "/mentor/grading?classId=1&assignmentId=10");
    await page
      .getByLabel("Status", { exact: true })
      .selectOption("NotSubmitted");
    await page.getByText("Missing Student", { exact: true }).waitFor();
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/submissions/missing") &&
          r.url().includes("search=Missing"),
      ),
      page
        .getByLabel("Search by student name", { exact: true })
        .fill("Missing"),
    ]);
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/api/submissions?") &&
          r.url().includes("status=Submitted"),
      ),
      page.getByLabel("Status", { exact: true }).selectOption("Submitted"),
    ]);
    assert(
      submissionRequests.some(
        (r) =>
          r.status === "Submitted" &&
          r.latestOnly === "true" &&
          r.search === "Missing",
      ),
    );

    role = "Student";
    await page.goto(origin + "/student/assignments/10");
    const discussion = page.getByRole("region", {
      name: "Submission discussion",
      exact: true,
    });
    await discussion
      .getByLabel("Your message", { exact: true })
      .fill("Please explain this result.");
    await discussion
      .getByRole("button", { name: "Post comment", exact: true })
      .click();
    await discussion.locator("p[role=alert]").waitFor();
    assert.equal(
      await discussion.getByLabel("Your message", { exact: true }).inputValue(),
      "Please explain this result.",
    );
    await page
      .getByRole("button", { name: "Back to assignments", exact: true })
      .click();
    const leave = page.getByRole("dialog", {
      name: "Leave the assignment?",
      exact: true,
    });
    await leave.waitFor();
    await leave.getByRole("button", { name: "Stay", exact: true }).click();
    assert.equal(
      await discussion.getByLabel("Your message", { exact: true }).inputValue(),
      "Please explain this result.",
    );
    failComment = false;
    await discussion
      .getByRole("button", { name: "Post comment", exact: true })
      .click();
    await discussion
      .getByText("Please explain this result.", { exact: true })
      .waitFor();
    assert.equal(
      await discussion.getByLabel("Your message", { exact: true }).inputValue(),
      "",
    );
    assert.equal(commentWrites, 2);
    await page
      .getByRole("button", { name: "Choose language", exact: true })
      .click();
    await page
      .getByRole("menuitemradio", { name: "Tiếng Việt", exact: true })
      .press("Enter");
    await page
      .getByRole("heading", { name: "Trao đổi về bài nộp", exact: true })
      .waitFor();
    await page.goto(origin + "/student/classes/1/sessions/30");
    await page
      .getByRole("heading", { name: "Trước buổi học", exact: true })
      .waitFor();
    await page
      .getByRole("heading", { name: "Sau buổi học", exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Xem trước tệp After Word", exact: true })
        .count(),
      0,
    );
    await page
      .getByRole("button", { name: "Tải xuống tệp After Word", exact: true })
      .waitFor();
    await page
      .getByText("Synthetic attendance outage", { exact: true })
      .waitFor();
    assert.equal(
      await page.getByText("Chưa điểm danh", { exact: true }).count(),
      0,
    );
    failAttendance = false;
    await page.getByRole("button", { name: "Thử lại", exact: true }).click();
    await page.getByText("Chưa điểm danh", { exact: true }).waitFor();
    failAttendance = true;
    await page
      .getByRole("button", { name: "Báo cáo điểm danh", exact: true })
      .click();
    await page
      .getByText("Synthetic attendance outage", { exact: true })
      .waitFor();
    assert.equal(await page.getByText(/sessions\)?,.*not taken/).count(), 0);
    failAttendance = false;
    await page.getByRole("button", { name: "Thử lại", exact: true }).click();
    await page.getByText("Lecturer:", { exact: false }).waitFor();
    await page
      .getByRole("button", { name: "Về buổi học", exact: true })
      .click();
    await page.screenshot({
      path: join(output, `student-session-${width}.png`),
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    console.log(
      `PASS ${width}: all coursework pages, outage/retry, material edit conflict/retry and containment, archive/restore, grading status/search/missing roster, returned-grade comment failure/retry, Vietnamese switch, unsent comment navigation guard, student pre/post materials and Word download-only.`,
    );
    await page.close();
  }
} catch (error) {
  if (lastPage && !lastPage.isClosed()) {
    console.log((await lastPage.locator("body").innerText()).slice(-7000));
    await lastPage.screenshot({
      path: join(output, "failure.png"),
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server.kill();
}
