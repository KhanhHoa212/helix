// Real routed UI, synthetic HTTP only: language switches must preserve business payloads.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { installWorkspaceFixtures } from "./teaching-workspace.browser.mjs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const origin = process.env.HELIX_WORKSPACE_ORIGIN || "http://127.0.0.1:5173";
const output = join(tmpdir(), "helix-mentor-i18n");
const stamp = "2026-10-25T01:00:00Z";
const paged = (items) => ({
  items,
  totalCount: items.length,
  pageSize: 10,
  pageNumber: 1,
  totalPages: 1,
});
const browser = await chromium.launch({ channel: "chrome", headless: true });
await mkdir(output, { recursive: true });

async function switchLanguage(page, language, modal = false) {
  if (modal) {
    // The header is inert behind a dialog. Change the actual shared browser
    // preference from another tab without dismissing or reconstructing the form.
    const peer = await page.context().newPage();
    try {
      await peer.goto(origin + "/welcome");
      await switchLanguage(peer, language);
    } finally {
      await peer.close();
    }
  } else {
    await page
      .getByRole("button", {
        name: /Choose language|Chọn ngôn ngữ/,
        exact: true,
      })
      .click();
    await page
      .getByRole("menuitemradio", {
        name: language === "vi" ? "Tiếng Việt" : "English",
      })
      .press("Enter");
  }
  await page.waitForFunction(
    (value) => document.documentElement.lang === value,
    language,
  );
}

async function contained(page) {
  const result = await page.evaluate(() => {
    const region = document.querySelector("[data-workspace-scroll]");
    const dialog = document.querySelector("[data-modal-dialog]");
    return {
      page: document.documentElement.scrollWidth <= window.innerWidth + 1,
      region: !region || region.scrollWidth <= region.clientWidth + 1,
      dialog:
        !dialog ||
        (dialog.getBoundingClientRect().left >= 0 &&
          dialog.getBoundingClientRect().right <= window.innerWidth + 1),
    };
  });
  assert.deepEqual(result, { page: true, region: true, dialog: true });
}

try {
  for (const width of (process.env.HELIX_MENTOR_WIDTHS || "375,768,1440")
    .split(",")
    .map(Number)) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      timezoneId: "America/Los_Angeles",
      reducedMotion: "reduce",
    });
    await context.addInitScript(() => {
      if (!localStorage.getItem("helix.ui.language.v1"))
        localStorage.setItem("helix.ui.language.v1", "en");
    });
    const state = await installWorkspaceFixtures(context);
    state.sessions[0] = {
      ...state.sessions[0],
      title: null,
      meetingLink: null,
      recordingLink: null,
      mentorName: "Mentor Authored Name",
      notes: "Keep this English teaching note.",
      classSessionNumber: 1,
      updatedAt: stamp,
    };
    state.rows.forEach((row) => {
      row.deadline = "2035-10-27T16:59:00Z";
    });
    const writes = [],
      errors = [];
    const attendance = {
      sessionId: 901,
      studentId: 41,
      studentName: "Learner Authored Name",
      status: "Present",
      note: "Keep authored note",
      isRecorded: true,
      isLocked: false,
      editableFrom: "2026-10-25T00:00:00Z",
      editableUntil: "2026-10-25T16:59:59Z",
      serverNow: "2026-10-25T01:00:00Z",
      updatedAt: stamp,
    };
    const question = {
      id: "q1",
      kind: "MultipleChoice",
      prompt: "Choose two animals.",
      context: "Keep the original English passage.",
      options: [
        { id: "A", text: "Cat" },
        { id: "B", text: "Desk" },
        { id: "C", text: "Dog" },
      ],
      acceptedAnswers: ["A", "C"],
      points: 10,
      sourcePage: 1,
      reviewed: true,
      image: null,
      explanation: "Authored explanation.",
    };
    const submission = {
      id: 21,
      assignmentId: 11,
      studentId: 41,
      studentName: attendance.studentName,
      attemptNumber: 1,
      status: "Submitted",
      textResponse: "Cat and Dog are animals.",
      files: [{ id: 32, fileName: "answer.docx", fileSize: 1024 }],
      currentGrade: null,
      submittedAt: stamp,
      updatedAt: stamp,
    };
    await context.route("**/api/assignments/options", (route) =>
      route.fulfill({
        json: {
          classes: [{ id: 13, name: "Communication B2" }],
          skillAreas: [{ id: 1, name: "Reading" }],
        },
      }),
    );
    await context.route("**/api/lookups/skill-areas", (route) =>
      route.fulfill({ json: [{ id: 1, name: "Reading" }] }),
    );
    await context.route("**/api/attendance/**", async (route) => {
      if (route.request().method() === "PUT") {
        const body = route.request().postDataJSON();
        writes.push({ kind: "attendance", body });
        Object.assign(attendance, body.marks[0], {
          recordedAt: stamp,
          recordedBy: 2,
        });
        return route.fulfill({ json: { saved: body.marks.length } });
      }
      return route.fulfill({ json: paged([attendance]) });
    });
    await context.route("**/api/sessions/901/teaching-details", (route) => {
      const body = route.request().postDataJSON();
      writes.push({ kind: "teaching", body });
      Object.assign(state.sessions[0], body);
      return route.fulfill({ json: state.sessions[0] });
    });
    await context.route("**/api/assignments/*/exercise/review", (route) =>
      route.fulfill({
        json: {
          assignmentId: 11,
          title: state.rows[0].title,
          configured: true,
          status: "approved",
          assignmentStatus: "Published",
          hasSubmissions: true,
          updatedAt: stamp,
          assignmentUpdatedAt: stamp,
          pages: [],
          draft: { title: state.rows[0].title, questions: [question] },
        },
      }),
    );
    await context.route(/\/api\/submissions(?:\?|$)/, (route) =>
      route.fulfill({ json: paged([submission]) }),
    );
    await context.route("**/api/submissions/21", (route) =>
      route.fulfill({ json: submission }),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on("pageerror", (error) => errors.push(error.message));

    await page.goto(origin + "/mentor/classes");
    await page
      .getByRole("heading", { name: "My Classes", exact: true })
      .waitFor();
    await switchLanguage(page, "vi");
    await page
      .getByRole("heading", { name: "Lớp của tôi", exact: true })
      .waitFor();
    await page
      .getByPlaceholder("Tìm theo lớp hoặc khóa học…")
      .fill("Communication");
    await switchLanguage(page, "en");
    assert.equal(
      await page.getByPlaceholder("Search by class or course…").inputValue(),
      "Communication",
    );
    await switchLanguage(page, "vi");
    await contained(page);

    // Reproduce the screenshot: no generated sessions, but the class still has content.
    const savedSessions = state.sessions;
    state.sessions = [];
    await page.goto(origin + "/mentor/classes/13");
    await page
      .getByText("Chưa có buổi học được xếp lịch cho", { exact: false })
      .waitFor();
    const emptyCopy = await page.locator("[data-workspace-scroll]").innerText();
    for (const word of [
      "No session slots",
      "Manage →",
      "Class Materials",
      "Assignments (",
    ])
      assert.ok(!emptyCopy.includes(word), word);
    assert.ok(emptyCopy.includes("Communication B2"));
    await contained(page);
    await page.screenshot({
      path: join(output, `empty-vi-${width}.png`),
      fullPage: true,
    });
    state.sessions = savedSessions;

    await page.goto(origin + "/mentor/classes/13");
    await page
      .getByRole("button", { name: "Sửa thông tin", exact: true })
      .waitFor();
    const nav = page.getByRole("navigation", {
      name: "Không gian buổi học",
      exact: true,
    });
    assert.equal(
      await nav
        .getByRole("button", { name: "Tổng quan", exact: true })
        .getAttribute("aria-current"),
      "page",
    );
    await page
      .getByRole("button", { name: "Sửa thông tin", exact: true })
      .click();
    await page
      .getByLabel("Chủ đề / Tên buổi học", { exact: true })
      .fill("My authored English lesson");
    await switchLanguage(page, "en", true);
    assert.equal(
      await page
        .getByLabel("Session Topic / Title", { exact: true })
        .inputValue(),
      "My authored English lesson",
    );
    await page
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await page
      .getByText("Teaching details updated successfully.", { exact: true })
      .waitFor();
    assert.deepEqual(writes.find((row) => row.kind === "teaching").body, {
      title: "My authored English lesson",
      meetingLink: null,
      recordingLink: null,
      notes: "Keep this English teaching note.",
      expectedUpdatedAt: stamp,
    });
    await switchLanguage(page, "vi");
    await page
      .getByText("Đã cập nhật thông tin giảng dạy.", { exact: true })
      .waitFor();

    await nav.getByRole("button", { name: "Điểm danh", exact: true }).click();
    await page
      .getByRole("group", { name: "Learner Authored Name", exact: true })
      .getByRole("button", { name: "Vắng", exact: true })
      .click();
    assert.equal(
      writes.filter((row) => row.kind === "attendance").length,
      0,
      "Selecting a status does not save a student individually",
    );
    await page
      .getByRole("button", { name: "Lưu điểm danh", exact: true })
      .click();
    await page.getByText("Đã điểm danh hôm nay", { exact: true }).waitFor();
    assert.equal(
      writes.find((row) => row.kind === "attendance").body.marks[0].status,
      "Absent",
    );
    await contained(page);

    await nav
      .getByRole("button", {
        name: width < 640 ? "Bài tập" : "Câu hỏi và bài tập",
        exact: true,
      })
      .click();
    await page
      .getByRole("button", { name: "Tạo bài tập", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByPlaceholder("Nhập tên mô tả bài tập...")
      .fill("Keep my English assignment title");
    await switchLanguage(page, "en", true);
    assert.equal(
      await dialog
        .getByPlaceholder("Enter a descriptive title...")
        .inputValue(),
      "Keep my English assignment title",
    );
    await switchLanguage(page, "vi", true);
    await contained(page);
    await page.screenshot({
      path: join(output, `assignment-form-vi-${width}.png`),
      fullPage: true,
    });
    await dialog.getByRole("button", { name: "Hủy", exact: true }).click();

    await page.goto(origin + "/mentor/classes/13?view=materials");
    await page
      .getByRole("button", { name: "Tải tài liệu lên", exact: true })
      .click();
    const materialDialog = page.getByRole("dialog");
    await materialDialog
      .getByPlaceholder("VD: Tài liệu đọc hiểu Bài 3")
      .fill("Authored document title");
    await switchLanguage(page, "en", true);
    assert.equal(
      await materialDialog
        .getByPlaceholder("e.g. Unit 3 Reading Comprehension Handout")
        .inputValue(),
      "Authored document title",
    );
    await switchLanguage(page, "vi", true);
    await contained(page);
    await materialDialog
      .getByRole("button", { name: "Hủy", exact: true })
      .click();

    await page.goto(origin + "/mentor/assignments/11/exercise?mode=practice");
    await page.getByText("Choose two animals.", { exact: true }).waitFor();
    await page
      .getByText("Chế độ luyện tập · Phản hồi tức thì", { exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: /Đăng cho lớp|Publish to Class/ })
        .count(),
      0,
    );
    await page.getByRole("checkbox").first().check();
    await switchLanguage(page, "en");
    assert.equal(
      await page.locator('input[type="checkbox"]').first().isChecked(),
      true,
    );
    await switchLanguage(page, "vi");
    await contained(page);
    await page.screenshot({
      path: join(output, `practice-vi-${width}.png`),
      fullPage: true,
    });

    await page.goto(origin + "/mentor/grading?classId=13&assignmentId=11");
    await page
      .getByRole("button", { name: "Xem và chấm bài", exact: true })
      .click();
    await page
      .getByRole("dialog", {
        name: "Xem bài nộp",
        exact: true,
      })
      .waitFor();
    const review = page.getByRole("dialog");
    await review.getByText(submission.textResponse, { exact: true }).waitFor();
    assert.equal(
      await review
        .getByRole("button", { name: "Xem tệp", exact: true })
        .count(),
      0,
      "Word remains download-only",
    );
    await switchLanguage(page, "en", true);
    await review
      .getByRole("button", { name: "Save grade", exact: true })
      .waitFor();
    await switchLanguage(page, "vi", true);
    await contained(page);
    await page.screenshot({
      path: join(output, `grading-vi-${width}.png`),
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(state.unexpected, []);
    console.log(
      `PASS Mentor EN–VI: ${width}px, empty/data states, dirty forms, raw attendance payload, practice and grading`,
    );
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`Screenshots: ${output}`);
