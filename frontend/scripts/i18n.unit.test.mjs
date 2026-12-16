import assert from "node:assert/strict";
import { after, test } from "node:test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  MemoryRouter,
  createMemoryRouter,
  RouterProvider,
} from "react-router-dom";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  root,
  cacheDir: fileURLToPath(
    new URL("../artifacts/i18n-unit/.vite", import.meta.url),
  ),
  configFile: false,
  appType: "custom",
  logLevel: "silent",
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  },
  server: { middlewareMode: true, hmr: false, watch: null },
});
after(() => vite.close());
const preferences = await vite.ssrLoadModule("/src/shared/i18n/preferences.ts");
const runtime = await vite.ssrLoadModule("/src/shared/i18n/config.ts");
const formatting = await vite.ssrLoadModule("/src/shared/i18n/formatting.ts");
const dates = await vite.ssrLoadModule("/src/shared/utils/date.ts");
const messages = await vite.ssrLoadModule("/src/shared/i18n/errorMessages.ts");
const academicMessages = await vite.ssrLoadModule(
  "/src/features/coordinator/utils/academicMessage.tsx",
);
const readiness = await vite.ssrLoadModule(
  "/src/features/coordinator/components/courseReadiness.ts",
);
const classMessages = await vite.ssrLoadModule(
  "/src/features/coordinator/utils/classMessages.ts",
);
const classState = await vite.ssrLoadModule(
  "/src/features/coordinator/utils/classWorkspaceState.ts",
);
const mentorCopy = await vite.ssrLoadModule("/src/features/mentor/i18n.tsx");
const { AssignmentCard } = await vite.ssrLoadModule(
  "/src/features/mentor/components/AssignmentCard.tsx",
);
const { SessionOverviewTab } = await vite.ssrLoadModule(
  "/src/features/mentor/components/SessionOverviewTab.tsx",
);

test("Mentor feedback resolves at display time and preserves authored values", async () => {
  const message = mentorCopy.mentorMessage("attendanceSavedForStudent", {
    name: "Authored English Name",
  });
  await runtime.changeLanguage("en");
  assert.equal(
    mentorCopy.formatMentorMessage(message),
    "Attendance saved for Authored English Name.",
  );
  await runtime.changeLanguage("vi");
  assert.equal(
    mentorCopy.formatMentorMessage(message),
    "Đã lưu điểm danh cho Authored English Name.",
  );
  assert.equal(mentorCopy.mentorStatus("Late", true), "Đi muộn");
  assert.equal(mentorCopy.mentorStatus("Late"), "Nộp muộn");
  assert.equal(
    mentorCopy.mentorStatus("UnexpectedLegacyStatus"),
    "UnexpectedLegacyStatus",
  );
  assert.deepEqual(message.values, { name: "Authored English Name" });
  assert.equal(
    mentorCopy.formatMentorMessage({
      code: "LEGACY",
      message: "Specific legacy detail.",
    }),
    "Specific legacy detail.",
  );
  await runtime.changeLanguage("en");
});

test("Mentor assignment cards translate actions without changing status decisions", async () => {
  const assignment = {
    id: 11,
    className: "English Learning Class",
    title: "Keep the English question title",
    status: "Published",
    hasInteractiveExercise: true,
    deadline: "2035-10-27T16:59:00Z",
    maxScore: 10,
  };
  const props = {
    assignment,
    onEdit() {},
    onPublish() {},
    onClose() {},
    onReopen() {},
    onDelete() {},
    onNavigateQuestions() {},
  };
  await runtime.changeLanguage("en");
  const english = renderToStaticMarkup(
    React.createElement(AssignmentCard, props),
  );
  assert.match(english, /View questions/);
  await runtime.changeLanguage("vi");
  const vietnamese = renderToStaticMarkup(
    React.createElement(AssignmentCard, props),
  );
  assert.match(vietnamese, /Xem câu hỏi/);
  assert.match(vietnamese, /Luyện tập/);
  assert.doesNotMatch(vietnamese, /Đăng bài/);
  assert.match(vietnamese, /Keep the English question title/);
  assert.equal(assignment.status, "Published");
  await runtime.changeLanguage("en");
});

test("Mentor overview translates labels, retaining authored notes and ISO session data", async () => {
  const session = {
    id: 901,
    status: "Upcoming",
    sessionDate: "2026-10-25",
    startTime: "07:00:00",
    endTime: "09:00:00",
    mentorName: "English Mentor Name",
    notes: "Original English teaching notes.",
  };
  await runtime.changeLanguage("vi");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const router = createMemoryRouter([
    {
      path: "/",
      element: React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(SessionOverviewTab, {
          session,
          isSessionMentor: true,
          onSessionUpdated() {},
        }),
      ),
    },
  ]);
  const markup = renderToStaticMarkup(
    React.createElement(RouterProvider, { router }),
  );
  client.clear();
  router.dispose();
  assert.match(markup, /Thông tin buổi/);
  assert.match(markup, /Sửa thông tin/);
  assert.doesNotMatch(markup, /Original English teaching notes\./);
  assert.equal(session.notes, "Original English teaching notes.");
  assert.match(markup, /25\/10\/2026/);
  assert.equal(session.sessionDate, "2026-10-25");
  assert.equal(session.startTime, "07:00:00");
  await runtime.changeLanguage("en");
});

function withWindow(value, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { value, configurable: true });
  try {
    return run();
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else delete globalThis.window;
  }
}

test("a first visit stays English even when the browser prefers Vietnamese", () => {
  assert.equal(
    withWindow(
      {
        navigator: { language: "vi-VN" },
        localStorage: { getItem: () => null },
      },
      preferences.readLanguage,
    ),
    "en",
  );
});
test("only explicit supported language choices are restored", () => {
  for (const [saved, expected] of [
    ["vi", "vi"],
    ["en", "en"],
    ["vi-VN", "en"],
    ["null", "en"],
    ["fr", "en"],
  ]) {
    assert.equal(
      withWindow(
        { localStorage: { getItem: () => saved } },
        preferences.readLanguage,
      ),
      expected,
    );
  }
});
test("unavailable storage cannot block the interface", () => {
  withWindow(
    {
      get localStorage() {
        throw new Error("blocked");
      },
    },
    () => {
      assert.equal(preferences.readLanguage(), "en");
      assert.doesNotThrow(() => preferences.saveLanguage("vi"));
    },
  );
});
test("language persistence writes only the UI preference", () => {
  const writes = [];
  withWindow(
    { localStorage: { setItem: (...args) => writes.push(args) } },
    () => preferences.saveLanguage("vi"),
  );
  assert.deepEqual(writes, [["helix.ui.language.v1", "vi"]]);
});
test("cross-tab subscription ignores unrelated or unsupported values and cleans up", () => {
  let listener;
  let removed;
  const storage = {};
  const received = [];
  withWindow(
    {
      localStorage: storage,
      addEventListener: (_, callback) => {
        listener = callback;
      },
      removeEventListener: (_, callback) => {
        removed = callback;
      },
    },
    () => {
      const stop = preferences.subscribeLanguagePreference((language) =>
        received.push(language),
      );
      listener({
        key: "helix.auth.session.v1",
        newValue: "vi",
        storageArea: storage,
      });
      listener({
        key: preferences.LANGUAGE_STORAGE_KEY,
        newValue: "fr",
        storageArea: storage,
      });
      listener({
        key: preferences.LANGUAGE_STORAGE_KEY,
        newValue: "vi",
        storageArea: {},
      });
      listener({
        key: preferences.LANGUAGE_STORAGE_KEY,
        newValue: "vi",
        storageArea: storage,
      });
      stop();
      assert.equal(removed, listener);
    },
  );
  assert.deepEqual(received, ["vi"]);
});
test("the active language updates labels, numbers and weekdays without changing values", async () => {
  await runtime.changeLanguage("en");
  assert.equal(runtime.translate("auth:signIn"), "Sign in");
  assert.equal(formatting.formatNumber(1234.5), "1,234.5");
  assert.equal(dates.formatDate("2026-10-27", "dddd"), "Tuesday");
  await runtime.changeLanguage("vi");
  assert.equal(runtime.translate("auth:signIn"), "Đăng nhập");
  assert.equal(formatting.formatNumber(1234.5), "1.234,5");
  assert.equal(dates.formatDate("2026-10-27", "dddd"), "thứ ba");
  assert.equal(dates.formatDate("2026-10-27"), "27/10/2026");
  assert.equal(dates.formatTimeOnly("17:30:00"), "17:30");
  await runtime.changeLanguage("en");
});
test("an existing coded error is translated at display time; legacy server text is preserved", async () => {
  const error = {
    code: "PASSWORD_MISMATCH",
    message: "Passwords do not match.",
  };
  await runtime.changeLanguage("en");
  assert.equal(messages.getErrorMessage(error), "Passwords do not match.");
  await runtime.changeLanguage("vi");
  assert.equal(messages.getErrorMessage(error), "Mật khẩu nhập lại chưa khớp.");
  const legacy = {
    code: "UNMIGRATED_ENDPOINT",
    message: "Specific business reason: Course A",
  };
  assert.equal(messages.getErrorMessage(legacy), legacy.message);
  await runtime.changeLanguage("en");
});

test("auth login errors are translated at display time in both EN and VI without leaking status", async () => {
  const error = {
    code: "AUTH_INVALID_CREDENTIALS",
    message: "Invalid email or password.",
  };
  await runtime.changeLanguage("en");
  assert.equal(
    messages.getErrorMessage(error),
    "Incorrect email or password. Please try again.",
  );
  await runtime.changeLanguage("vi");
  assert.equal(
    messages.getErrorMessage(error),
    "Email hoặc mật khẩu không chính xác. Vui lòng thử lại.",
  );
  const legacy = {
    message: "Invalid email or password.",
  };
  assert.equal(
    messages.getErrorMessage(legacy),
    "Email hoặc mật khẩu không chính xác. Vui lòng thử lại.",
  );
  await runtime.changeLanguage("en");
});
test("Vietnamese falls back to English when a translation is missing", async () => {
  runtime.i18n.addResource("en", "common", "auditFallback", "English fallback");
  await runtime.changeLanguage("vi");
  assert.equal(runtime.i18n.t("auditFallback"), "English fallback");
  await runtime.changeLanguage("en");
});

test("academic feedback translates at display time and preserves user-entered text", async () => {
  const name = "Hope School · Academic Writing & Reading";
  const notice = {
    key: "duplicate.programSuccess",
    values: { name, courses: 2, classes: 3 },
  };
  await runtime.changeLanguage("en");
  const english = academicMessages.formatAcademicMessage(notice);
  await runtime.changeLanguage("vi");
  const vietnamese = academicMessages.formatAcademicMessage(notice);
  assert.ok(english.includes(name));
  assert.ok(vietnamese.includes(name));
  assert.notEqual(english, vietnamese);
  assert.match(vietnamese, /2 khóa học/);
  assert.match(vietnamese, /3 mẫu lớp học/);
  assert.deepEqual(notice.values, { name, courses: 2, classes: 3 });
  assert.equal(
    academicMessages.formatAcademicMessage({
      message: "Legacy business reason",
      code: "LEGACY",
    }),
    "Legacy business reason",
  );
  await runtime.changeLanguage("en");
});

test("readiness wording preserves closed, draft, empty and overlapping gap semantics", async () => {
  const course = {
    status: "Active",
    programStatus: "Active",
    classesCount: 1,
    operationalClassesCount: 1,
    classesMissingMentorCount: 1,
    classesMissingScheduleCount: 1,
  };
  await runtime.changeLanguage("en");
  assert.equal(
    readiness.courseReadiness(course).text,
    "1 mentor gap · 1 schedule gap",
  );
  await runtime.changeLanguage("vi");
  const active = readiness.courseReadiness(course);
  assert.ok(active.hasGaps);
  assert.match(active.text, /1 lớp cần rà soát giảng viên/);
  assert.match(active.text, /1 lớp thiếu lịch học/);
  assert.ok(!active.text.includes("2 lớp"));
  const draft = readiness.courseReadiness({
    ...course,
    programStatus: "Draft",
  });
  assert.ok(draft.preparing);
  assert.match(draft.text, /^Chuẩn bị:/);
  const closed = readiness.courseReadiness({ ...course, status: "Archived" });
  assert.equal(closed.hasGaps, false);
  assert.equal(closed.text, "Đã ngừng triển khai");
  assert.equal(
    readiness.courseReadiness({ ...course, classesCount: 0 }).text,
    "Chưa có lớp",
  );
  await runtime.changeLanguage("en");
});

test("academic statuses, level labels and counts change only their presentation", async () => {
  const values = [
    "Draft",
    "Active",
    "Completed",
    "Archived",
    "Upcoming",
    "InProgress",
  ];
  await runtime.changeLanguage("vi");
  assert.deepEqual(values.map(academicMessages.academicStatus), [
    "Bản nháp",
    "Đang hoạt động",
    "Đã hoàn thành",
    "Đã lưu trữ",
    "Sắp diễn ra",
    "Đang diễn ra",
  ]);
  assert.equal(academicMessages.academicStatus("FutureValue"), "FutureValue");
  assert.equal(academicMessages.academicLevel("Intermediate"), "Trung cấp");
  assert.equal(academicMessages.academicLevel("B2"), "B2");
  assert.equal(
    runtime.translate("academic:fields.classCount", { count: 0 }),
    "0 lớp",
  );
  await runtime.changeLanguage("en");
  assert.equal(
    runtime.translate("academic:fields.classCount", { count: 1 }),
    "1 class",
  );
  assert.equal(
    runtime.translate("academic:fields.classCount", { count: 2 }),
    "2 classes",
  );
  assert.equal(
    runtime.translate("academic:duplicate.classTemplatesHint", { count: 1 }),
    "Creates 1 class template with capacity preserved.",
  );
});

test("Vietnamese editor options keep API enums and the selected status unchanged", async () => {
  const programEditor = await vite.ssrLoadModule(
    "/src/features/coordinator/components/ProgramEditorDialog.tsx",
  );
  const courseEditor = await vite.ssrLoadModule(
    "/src/features/coordinator/components/CourseEditorDialog.tsx",
  );
  const classEditor = await vite.ssrLoadModule(
    "/src/features/coordinator/components/ClassEditorDialog.tsx",
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const render = (component, props) =>
    renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(component, { open: true, onClose() {}, ...props }),
      ),
    );
  const optionValues = (html) =>
    [...html.matchAll(/<option\b[^>]*value="([^"]*)"/g)].map(
      (match) => match[1],
    );
  await runtime.changeLanguage("vi");
  const programHtml = render(programEditor.default, {
    program: {
      id: 1,
      name: "English Program",
      status: "Active",
      startDate: "2026-10-01",
      endDate: "2026-12-31",
      coursesCount: 0,
    },
  });
  assert.deepEqual(optionValues(programHtml), ["Draft", "Active", "Completed"]);
  assert.match(
    programHtml,
    /<option[^>]*value="Active"[^>]*selected=""[^>]*>Đang hoạt động<\/option>/,
  );
  const classHtml = render(classEditor.default, {
    classItem: {
      id: 1,
      name: "Class A",
      courseId: 1,
      courseName: "English",
      capacity: 20,
      status: "InProgress",
      startDate: "2026-10-01",
      endDate: "2026-12-31",
      sessionsCount: 0,
    },
  });
  // Class status uses CoordinatorSelectDropdown: closed, it renders only the trigger, so the
  // API enum never reaches the markup and the selected status shows its Vietnamese label.
  const classStatusTrigger = classHtml.match(
    /<button[^>]*aria-haspopup="listbox"[^>]*aria-label="Trạng thái"[^>]*>[\s\S]*?<\/button>/,
  )?.[0];
  assert.ok(classStatusTrigger, "class status dropdown trigger is rendered");
  assert.match(classStatusTrigger, /title="Đang diễn ra"/);
  assert.match(classStatusTrigger, />Đang diễn ra</);
  assert.doesNotMatch(classStatusTrigger, /InProgress/);
  const courseHtml = render(courseEditor.default, {
    course: {
      id: 1,
      name: "English Course",
      programId: 1,
      level: "Intermediate",
      status: "Active",
    },
    programName: "English Program",
  });
  assert.ok(optionValues(courseHtml).includes("Intermediate"));
  assert.ok(!optionValues(courseHtml).includes("Trung cấp"));
  client.clear();
  await runtime.changeLanguage("en");
});

test("structured schedule weekdays are localized while free-form learning text is preserved", async () => {
  const { ScheduleSummary } = await vite.ssrLoadModule(
    "/src/features/coordinator/components/ClassDirectoryCells.tsx",
  );
  const slots = [
    { dayOfWeek: "Tuesday", startTime: "17:00:00", endTime: "18:00:00" },
  ];
  const render = (props) =>
    renderToStaticMarkup(React.createElement(ScheduleSummary, props));
  await runtime.changeLanguage("en");
  assert.ok(render({ slots }).includes("Tue (17:00 - 18:00)"));
  await runtime.changeLanguage("vi");
  assert.ok(render({ slots }).includes("Thứ 3 (17:00 - 18:00)"));
  assert.ok(
    render({ pattern: "Academic reading practice" }).includes(
      "Academic reading practice",
    ),
  );
  assert.ok(render({}).includes("Chưa có lịch học"));
  assert.deepEqual(slots, [
    { dayOfWeek: "Tuesday", startTime: "17:00:00", endTime: "18:00:00" },
  ]);
  await runtime.changeLanguage("en");
});

test("language changes cannot change class capabilities, closure reasons or navigation states", async () => {
  const detail = {
    id: 1,
    status: "Upcoming",
    programStatus: "Active",
    courseStatus: "Active",
    startDate: "2026-10-27",
    endDate: "2026-11-03",
    periodValid: true,
    mentor: { id: 5 },
    mentorAvailable: true,
    scheduleSlots: [
      { dayOfWeek: "Tuesday", startTime: "17:00", endTime: "18:00" },
    ],
    nonCancelledSessionsCount: 0,
    canGenerateSessions: true,
    canReassignMentor: true,
  };
  for (const change of [
    {},
    { status: "InProgress", hasDeliveryStarted: true },
    { status: "Archived" },
    { programStatus: "Completed" },
  ]) {
    await runtime.changeLanguage("en");
    const english = classState.getClassWorkspaceState({ ...detail, ...change });
    await runtime.changeLanguage("vi");
    const vietnamese = classState.getClassWorkspaceState({
      ...detail,
      ...change,
    });
    assert.deepEqual(vietnamese, english);
    if (english.closed)
      assert.notEqual(
        classMessages.classClosureMessage(english.closedReasonCode),
        english.closedReason,
      );
  }
  assert.equal(classMessages.classNavigatorMessage(null), "");
  assert.match(
    classMessages.classNavigatorMessage("outside"),
    /vẫn được giữ mở/,
  );
  assert.match(
    classMessages.classNavigatorMessage("checking"),
    /^Đang cập nhật/,
  );
  assert.match(
    classMessages.classNavigatorMessage("unavailable"),
    /^Không tải được/,
  );
  await runtime.changeLanguage("en");
});

test("enrollment, account, settings and weekdays retain their distinct business context", async () => {
  await runtime.changeLanguage("vi");
  assert.equal(classMessages.enrollmentLabel("Active"), "Đã ghi danh");
  assert.equal(classMessages.studentAccountLabel("Active"), "Đang hoạt động");
  assert.equal(classMessages.studentAccountLabel("Pending"), "Chờ kích hoạt");
  assert.equal(classMessages.classSettingsStatus("Assigned"), "Đã phân công");
  assert.equal(classMessages.classSettingsStatus("Reference"), "Tham khảo");
  assert.equal(classMessages.classWeekdayLabel("Tuesday"), "Thứ Ba");
  assert.equal(
    classMessages.classWeekdayLabel("User-defined day"),
    "User-defined day",
  );
  await runtime.changeLanguage("en");
  assert.equal(classMessages.classWeekdayLabel("Tuesday"), "Tuesday");
});

test("grades and penalty percentages keep their original precision", async () => {
  await runtime.changeLanguage("en");
  assert.equal(formatting.formatPercentageValue(90.251), "90.251%");
  await runtime.changeLanguage("vi");
  assert.equal(formatting.formatPercentageValue(90.251), "90,251%");
  assert.equal(formatting.formatPercentageValue(2.5), "2,5%");
  assert.equal(formatting.formatPercentageValue(0), "0%");
  await runtime.changeLanguage("en");
});

test("material access errors use codes and translate at display time", async () => {
  const error = {
    code: "MATERIAL_POPUP_BLOCKED",
    message: "Allow pop-ups to open this material.",
  };
  await runtime.changeLanguage("en");
  assert.equal(messages.getErrorMessage(error), error.message);
  await runtime.changeLanguage("vi");
  assert.equal(
    messages.getErrorMessage(error),
    "Cho phép mở cửa sổ bật lên để xem tài liệu này.",
  );
  await runtime.changeLanguage("en");
});

test("real Classes tabs, Settings identifiers and schedule enums remain stable in Vietnamese", async () => {
  const { default: Students } = await vite.ssrLoadModule(
    "/src/features/coordinator/components/ClassStudentsTab.tsx",
  );
  const { default: Settings } = await vite.ssrLoadModule(
    "/src/features/coordinator/components/ClassSetupTab.tsx",
  );
  const { default: Schedule } = await vite.ssrLoadModule(
    "/src/features/coordinator/components/ClassScheduleDialog.tsx",
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const detail = {
    id: 1,
    name: "English Class",
    courseId: 1,
    courseName: "English Course",
    capacity: 25,
    activeEnrollmentsCount: 3,
    status: "Upcoming",
    programStatus: "Active",
    courseStatus: "Active",
    startDate: "2026-10-27",
    endDate: "2026-11-03",
    programStartDate: "2026-10-01",
    programEndDate: "2026-12-31",
    mentor: { id: 5, fullName: "English Mentor" },
    mentorAvailable: true,
    scheduleSlots: [
      { dayOfWeek: "Tuesday", startTime: "17:00", endTime: "18:00" },
    ],
    nonCancelledSessionsCount: 0,
    completedSessionsCount: 0,
    cancelledSessionsCount: 0,
    canGenerateSessions: true,
    canReassignMentor: true,
    updatedAt: "2026-10-27T00:00:00Z",
  };
  client.setQueryData(["timetable", "configuration"], {
    version: "v1",
    slots: [{ number: 1, startTime: "17:00", endTime: "18:00" }],
  });
  const render = (Component, props) =>
    renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(Component, props),
        ),
      ),
    );
  await runtime.changeLanguage("vi");
  const students = render(Students, { classDetail: detail });
  assert.match(
    students,
    /aria-selected="true"[^>]*>Học viên hiện tại \(3\)<\/button>/,
  );
  assert.ok(students.includes("Đã chuyển lớp"));
  const settings = render(Settings, {
    classDetail: detail,
    onFeedback() {},
    onSessionsGenerated() {},
    onEditClass() {},
    onOpenSessions() {},
  });
  assert.ok(settings.includes('data-setup-section="sessions"'));
  assert.ok(settings.includes("Đã lưu"));
  const openedSettings = render(Settings, {
    classDetail: detail,
    initialSection: "sessions",
    onFeedback() {},
    onSessionsGenerated() {},
    onEditClass() {},
    onOpenSessions() {},
  });
  assert.match(
    openedSettings,
    /data-setup-section="sessions"[^]*?aria-expanded="true"/,
  );
  const unavailableSettings = render(Settings, {
    classDetail: { ...detail, mentorAvailable: false },
    onFeedback() {},
    onSessionsGenerated() {},
    onEditClass() {},
    onOpenSessions() {},
  });
  assert.match(
    unavailableSettings,
    /text-amber-700 border-amber-200[^]*?>Không khả dụng<\/span>/,
  );
  const { formatStatusLabel } = await vite.ssrLoadModule(
    "/src/components/ui/index.tsx",
  );
  assert.equal(formatStatusLabel("Done"), "Đã hoàn thành");
  const schedule = render(Schedule, {
    open: true,
    mode: "schedule",
    classId: 1,
    className: detail.name,
    expectedClassUpdatedAt: detail.updatedAt,
    programStartDate: detail.programStartDate,
    programEndDate: detail.programEndDate,
    startDate: detail.startDate,
    endDate: detail.endDate,
    scheduleSlots: detail.scheduleSlots,
    onClose() {},
    onGenerated() {},
  });
  assert.match(
    schedule,
    /<option[^>]*value="Tuesday"[^>]*selected=""[^>]*>Thứ Ba<\/option>/,
  );
  assert.ok(!schedule.includes('value="Thứ Ba"'));
  assert.ok(schedule.includes("Có 2 buổi học trong thời gian triển khai này."));
  assert.ok(schedule.includes("English Class"));
  client.clear();
  await runtime.changeLanguage("en");
});

test("library metadata stays authored while labels, errors and feedback follow the UI language", async () => {
  const { MaterialTable } = await vite.ssrLoadModule(
    "/src/features/materials/components/MaterialTable.tsx",
  );
  const { UiNotice, formatUiMessage } = await vite.ssrLoadModule(
    "/src/shared/i18n/message.tsx",
  );
  const { normalizeApiError } = await vite.ssrLoadModule(
    "/src/shared/api/apiError.ts",
  );
  const material = {
    id: 7,
    title: "Read and answer in English",
    description: "Write a paragraph.",
    fileType: "Pdf",
    skillAreaName: "Reading",
    level: "All",
    createdAt: "2026-12-08T03:00:00Z",
  };
  const feedback = {
    key: "materials:reused",
    values: { name: material.title },
  };
  const coded = normalizeApiError(
    Object.assign(new Error("Word files are available to download only."), {
      code: "MATERIAL_DOWNLOAD_ONLY",
    }),
  );
  for (const language of ["en", "vi"]) {
    await runtime.changeLanguage(language);
    const markup = renderToStaticMarkup(
      React.createElement(MaterialTable, {
        materials: [material],
        actions: () => null,
      }),
    );
    assert.ok(markup.includes(material.title));
    assert.ok(markup.includes(material.description));
    assert.ok(markup.includes("Reading"));
    assert.ok(markup.includes("08/12/2026"));
    assert.ok(markup.includes(language === "vi" ? "Mọi trình độ" : "All"));
    assert.ok(formatUiMessage(feedback).includes(material.title));
    assert.ok(
      renderToStaticMarkup(
        React.createElement(UiNotice, { message: feedback }),
      ).includes(
        language === "vi" ? "Sử dụng tệp đã có" : "Using existing file",
      ),
    );
    assert.ok(
      messages
        .getErrorMessage(coded)
        .includes(language === "vi" ? "chỉ hỗ trợ tải xuống" : "download only"),
    );
  }
  await runtime.changeLanguage("en");
});

test("the real timetable localizes each role without changing filters, session order or times", async () => {
  const { default: Timetable } = await vite.ssrLoadModule(
    "/src/features/sessions/pages/WeeklyTimetablePage.tsx",
  );
  const { default: Configuration } = await vite.ssrLoadModule(
    "/src/features/sessions/components/TimetableConfigurationDialog.tsx",
  );
  const { AuthProvider } = await vite.ssrLoadModule(
    "/src/features/auth/AuthContext.tsx",
  );
  const configuration = {
    version: "v1",
    slots: [{ number: 1, startTime: "17:00:00", endTime: "18:00:00" }],
  };
  const session = {
    id: 1,
    classId: 7,
    className: "English Class",
    mentorId: 50,
    mentorName: "Mentor Review",
    sessionDate: "2026-12-08",
    startTime: "17:00:00",
    endTime: "18:00:00",
    classSessionNumber: 8,
    title: "Read the passage in English",
    status: "Upcoming",
    meetingLink: "https://example.test/room",
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(["timetable", "configuration"], configuration);
  const render = (Component, props, entry = "/?week=2026-12-07&classId=7") =>
    renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(
          MemoryRouter,
          { initialEntries: [entry] },
          React.createElement(
            AuthProvider,
            { restore: false },
            React.createElement(Component, props),
          ),
        ),
      ),
    );
  const viTitles = {
    Coordinator: "Thời khóa biểu toàn trường",
    Mentor: "Lịch giảng dạy",
    Student: "Lịch học",
    Admin: "Thời khóa biểu toàn trường",
  };
  for (const role of Object.keys(viTitles)) {
    client.setQueryData(
      [
        "sessions",
        "timetable",
        role,
        "2026-12-07",
        role === "Coordinator" ? 7 : undefined,
        undefined,
        undefined,
        undefined,
      ],
      [session],
    );
    client.setQueryData(["sessions", "options", role], {
      classes: [
        {
          id: 7,
          name: session.className,
          courseId: 3,
          courseName: "Reading course",
          programId: 2,
          programName: "Hope School",
          canSchedule: true,
        },
      ],
      mentors: [{ id: 50, name: session.mentorName }],
    });
    await runtime.changeLanguage("en");
    const en = render(Timetable, { role });
    assert.ok(en.includes("Session 8"));
    assert.ok(en.includes("Google Calendar"));
    await runtime.changeLanguage("vi");
    const vi = render(Timetable, { role });
    assert.ok(vi.includes(viTitles[role]));
    assert.ok(vi.includes("Buổi 8"));
    assert.ok(vi.includes("Khung giờ 1"));
    assert.match(vi, /tháng 12/i);
    assert.ok(vi.includes("17:00–18:00"));
    assert.ok(vi.includes(session.title));
    if (role === "Coordinator") {
      assert.match(vi, /value="7"[^>]*selected=""/);
      assert.ok(vi.includes('href="/coordinator/classes/7/sessions"'));
    } else assert.ok(!vi.includes("Cấu hình khung giờ"));
  }
  const config = render(Configuration, {
    configuration,
    onClose() {},
    onSaved() {},
  });
  assert.ok(config.includes('value="17:00"'));
  assert.ok(config.includes('value="18:00"'));
  assert.ok(config.includes("60 phút"));
  assert.ok(config.includes("Các buổi học hiện có giữ nguyên giờ đã xếp."));
  client.clear();
  await runtime.changeLanguage("en");
});

test("Overview translates legal setup actions and preserves filters, destinations and learning content", async () => {
  const { OverviewActionCenter: Center } = await vite.ssrLoadModule(
    "/src/features/coordinator/components/overview/OverviewActionCenter.tsx",
  );
  const { OverviewAgendaTimeline: Agenda } = await vite.ssrLoadModule(
    "/src/features/coordinator/components/overview/OverviewAgendaTimeline.tsx",
  );
  const { OverviewHeader: Header } = await vite.ssrLoadModule(
    "/src/features/coordinator/components/overview/OverviewHeader.tsx",
  );
  const model = await vite.ssrLoadModule(
    "/src/features/coordinator/components/overview/actionCenterModel.ts",
  );
  const issue = {
    classId: 7,
    className: "English Class",
    courseName: "Reading",
    programName: "Hope 2026",
    status: "Upcoming",
    programStatus: "Active",
    missingMentor: true,
    missingPeriod: true,
    missingSchedule: true,
    hasDeliveryStarted: false,
  };
  const overview = {
    asOfUtc: "2026-10-27T00:00:00Z",
    operationalClassesCount: 7,
    attention: [issue],
    attentionCounts: { all: 7, mentor: 5, period: 4, schedule: 3 },
  };
  const render = (Component, props) =>
    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/coordinator?setupIssue=Schedule"] },
        React.createElement(Component, props),
      ),
    );
  let expectedAction;
  for (const lang of ["en", "vi"]) {
    await runtime.changeLanguage(lang);
    const action = model.setupSummary(issue, "Schedule");
    if (expectedAction) assert.deepEqual(action, expectedAction);
    expectedAction = action;
    const html = render(Center, {
      overview,
      issueFilter: "Schedule",
      onIssueFilter() {},
    });
    assert.ok(html.includes('href="/coordinator/classes/7/settings#period"'));
    assert.ok(html.includes('href="/coordinator/classes?setupIssue=Schedule"'));
    assert.ok(html.includes("English Class"));
    assert.ok(
      html.includes(
        lang === "vi" ? "Thiết lập thời gian học" : "Set delivery period",
      ),
    );
    assert.ok(
      html.includes(
        lang === "vi"
          ? "Cần thiết lập ngày học trước."
          : "Dates are required first.",
      ),
    );
    assert.ok(
      html.includes(
        lang === "vi"
          ? "giảng viên và lịch học hằng tuần"
          : "mentor and weekly schedule",
      ),
    );
    const started = render(Center, {
      overview: {
        ...overview,
        attention: [{ ...issue, hasDeliveryStarted: true }],
      },
      issueFilter: "Mentor",
      onIssueFilter() {},
    });
    assert.ok(
      !started.includes('href="/coordinator/classes/7/settings#mentor"'),
    );
    assert.ok(
      started.includes(lang === "vi" ? "Rà soát lớp học" : "Review class"),
    );
    const agenda = render(Agenda, {
      today: "2026-12-08",
      mode: "today",
      onMode() {},
      sessions: [
        {
          id: 1,
          classId: 7,
          className: issue.className,
          title: "Answer in English",
          mentorName: "Mentor Example",
          sessionDate: "2026-12-08",
          startTime: "17:00:00",
          endTime: "18:00:00",
          status: "Upcoming",
        },
      ],
    });
    assert.ok(agenda.includes("Answer in English"));
    assert.ok(agenda.includes('href="/coordinator/classes/7/sessions"'));
    assert.ok(agenda.includes("17:00–18:00"));
  }
  assert.ok(
    render(Header, {
      attentionCount: 1,
      sessionsToday: 1000,
      refreshing: false,
      onRefresh() {},
    }).includes("1.000 buổi học"),
  );
  await runtime.changeLanguage("en");
  assert.ok(
    render(Header, {
      attentionCount: 1,
      sessionsToday: 1,
      refreshing: false,
      onRefresh() {},
    }).includes("1 session today"),
  );
});

test("import review uses contextual statuses while preserving authored feedback and raw API filters", async () => {
  const { default: Detail } = await vite.ssrLoadModule(
    "/src/features/student-imports/components/ImportBatchDetailView.tsx",
  );
  const { default: List } = await vite.ssrLoadModule(
    "/src/features/student-imports/components/ImportBatchListView.tsx",
  );
  const { AuthProvider } = await vite.ssrLoadModule(
    "/src/features/auth/AuthContext.tsx",
  );
  const { Routes, Route } = await import("react-router-dom");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const user = {
    id: 99,
    fullName: "Reviewer",
    role: "Coordinator",
    status: "Active",
  };
  const batch = {
    id: 91,
    fileName: "English names.xlsx",
    status: "Pending",
    totalRecords: 1,
    submittedById: 77,
    submittedByName: "Hope Reviewer",
    createdAt: "2026-10-27T00:00:00Z",
    updatedAt: "version-1",
    rows: [
      {
        id: 1,
        sourceRowNumber: 2,
        fullName: "English Learner",
        email: "learner@example.test",
        phone: null,
        createdUserId: null,
      },
    ],
  };
  const render = (Component, path) =>
    renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(
          MemoryRouter,
          { initialEntries: [path] },
          React.createElement(
            AuthProvider,
            {
              restore: false,
              initialSession: {
                isAuthenticated: true,
                user,
                accessToken: "synthetic",
              },
            },
            React.createElement(
              Routes,
              null,
              React.createElement(Route, {
                path: "/imports/:id",
                element: React.createElement(Component, {
                  review: true,
                  basePath: "/imports",
                }),
              }),
              React.createElement(Route, {
                path: "/imports",
                element: React.createElement(Component, {
                  review: true,
                  basePath: "/imports",
                }),
              }),
            ),
          ),
        ),
      ),
    );
  for (const lang of ["en", "vi"]) {
    await runtime.changeLanguage(lang);
    for (const status of ["Pending", "Approved", "Rejected", "Cancelled"]) {
      client.setQueryData(["student-imports", "99:Coordinator", "detail", 91], {
        ...batch,
        status,
        rejectionReason: "Please check the original spreadsheet.",
      });
      const html = render(Detail, "/imports/91?classId=7");
      assert.ok(html.includes(batch.fileName));
      assert.ok(html.includes("English Learner"));
      assert.ok(html.includes("learner@example.test"));
      assert.ok(html.includes(runtime.translate(`imports:status.${status}`)));
      const buttonLabels = [
        ...html.matchAll(/<button\b[\s\S]*?<\/button>/g),
      ].map((match) => match[0].replace(/<[^>]*>/g, ""));
      assert.equal(
        buttonLabels.includes(runtime.translate("imports:approve")),
        status === "Pending",
      );
      if (status === "Rejected")
        assert.ok(html.includes("Please check the original spreadsheet."));
    }
    const params = {
      pageNumber: 2,
      pageSize: 20,
      status: "Approved",
      searchTerm: "English",
    };
    client.setQueryData(["student-imports", "99:Coordinator", "list", params], {
      items: [{ ...batch, status: "Approved" }],
      totalCount: 21,
      totalPages: 2,
      pageNumber: 2,
      pageSize: 20,
    });
    const html = render(
      List,
      "/imports?status=Approved&search=English&page=2&pageSize=20&classId=7",
    );
    assert.ok(html.includes('href="/imports/91?classId=7"'));
    assert.ok(html.includes('value="English"'));
    assert.ok(html.includes(batch.fileName));
  }
  client.clear();
  await runtime.changeLanguage("en");
});

test("monitoring translates the live readings and preserves weighted counts, unknown attendance and authored evidence", async () => {
  const { LiveOperations } = await vite.ssrLoadModule(
    "/src/features/coordinator/components/monitoring/LiveOperations.tsx",
  );
  const { LiveLearning } = await vite.ssrLoadModule(
    "/src/features/coordinator/components/monitoring/LiveLearning.tsx",
  );
  const { LiveStudentEvidence } = await vite.ssrLoadModule(
    "/src/features/coordinator/components/monitoring/LiveStudentEvidence.tsx",
  );
  const { WidgetState } = await vite.ssrLoadModule(
    "/src/features/coordinator/components/dashboard-preview/PreviewPrimitives.tsx",
  );
  const page = (items) => ({
    items,
    totalCount: items.length,
    totalPages: 1,
    pageNumber: 1,
    pageSize: 20,
  });
  const attendance = {
    present: 30,
    late: 4,
    absent: 3,
    excused: 1,
    unrecorded: 2,
  };
  const assignments = {
    missing: 2,
    awaitingGrade: 3,
    unreleased: 1,
    returned: 9,
  };
  const period = {
    asOfUtc: "2026-11-30T00:00:00Z",
    fromDate: "2026-11-02",
    toDate: "2026-11-29",
  };
  const operations = {
    asOfUtc: period.asOfUtc,
    operationalClasses: 2,
    inProgressClasses: 1,
    preparationClasses: 1,
    enrollmentSeats: 23,
    uniqueStudents: 22,
    capacity: 40,
    mentorAssigned: 1,
    scheduleConfigured: 1,
    missingPeriod: 1,
    withoutSessions: 1,
    upcomingSessions: 6,
    completedSessions: 8,
    cancelledSessions: 1,
    classes: page([
      {
        classId: 11,
        name: "Sample class A",
        courseId: 3,
        courseName: "Sample course",
        programId: 2,
        programName: "Sample program",
        status: "InProgress",
        enrollmentSeats: 18,
        capacity: 20,
        mentorName: "Sample mentor",
        missingMentor: false,
        missingSchedule: false,
        missingPeriod: false,
        sessions: 14,
        upcomingSessions: 6,
      },
      {
        classId: 12,
        name: "Sample class B",
        courseId: 3,
        courseName: "Sample course",
        programId: 2,
        programName: "Sample program",
        status: "Upcoming",
        enrollmentSeats: 5,
        capacity: 20,
        mentorName: null,
        missingMentor: true,
        missingSchedule: true,
        missingPeriod: true,
        sessions: 0,
        upcomingSessions: 0,
      },
    ]),
    mentorLoad: [
      { mentorId: 7, name: "Sample mentor", classes: 1, enrollmentSeats: 18 },
    ],
  };
  const learning = {
    ...period,
    attendance,
    assignments,
    trend: [
      { weekStart: "2026-11-02", attendance, assignments },
      { weekStart: "2026-11-09", attendance, assignments },
    ],
    classes: page([
      {
        classId: 11,
        name: "Sample class A",
        courseName: "Sample course",
        programName: "Sample program",
        attendance,
        assignments,
      },
    ]),
    awaitingGrade: 3,
    unreleased: 1,
    mentorQueue: [
      { mentorId: 7, name: "Sample mentor", awaitingGrade: 3, unreleased: 1 },
    ],
    eligibilityNote: "Server note written by the school, kept as written.",
  };
  const students = {
    ...period,
    students: page([
      {
        studentId: 21,
        name: "Sample student",
        classId: 11,
        className: "Sample class A",
        courseName: "Sample course",
        programName: "Sample program",
        attendance,
        assignments,
      },
    ]),
    eligibilityNote: "Server note written by the school, kept as written.",
  };
  const data = [operations, learning, students];
  const snapshot = structuredClone(data);
  const render = (Component, value) =>
    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(Component, {
          resource: { data: value, loading: false, error: false, retry() {} },
          inspect() {},
          demo: false,
        }),
      ),
    );
  for (const lang of ["en", "vi"]) {
    await runtime.changeLanguage(lang);
    for (const [Component, value, title] of [
      [LiveOperations, data[0], "monitoring:opsHealth"],
      [LiveLearning, data[1], "monitoring:learningHealth"],
      [LiveStudentEvidence, data[2], "monitoring:pageEvidence"],
    ]) {
      const html = render(Component, value);
      assert.ok(
        html.replaceAll("&amp;", "&").includes(runtime.translate(title)),
        `${lang}: ${title}`,
      );
      assert.ok(!html.includes("monitoring:"));
      if (Component === LiveLearning)
        assert.ok(
          html.includes(value.eligibilityNote),
          "legacy server evidence stays original",
        );
    }
    const failed = renderToStaticMarkup(
      React.createElement(WidgetState, { error: true, retry() {} }),
    );
    assert.ok(failed.includes(runtime.translate("monitoring:liveFailed")));
    const noRecords = {
      ...data[1],
      attendance: {
        present: 0,
        late: 0,
        absent: 0,
        excused: 0,
        unrecorded: 10,
      },
    };
    const html = render(LiveLearning, noRecords);
    assert.ok(html.includes(runtime.translate("monitoring:notEnough")));
    assert.ok(
      html.includes(
        runtime.translate("monitoring:attendanceNotRecorded", { count: 10 }),
      ),
    );
  }
  assert.deepEqual(data, snapshot);
  await runtime.changeLanguage("en");
});

test("assessment management/detail/results translate labels without translating questions, answer options, raw statuses or scores", async () => {
  const { Routes, Route } = await import("react-router-dom");
  const { AssessmentDetailPage: Detail } = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/pages/AssessmentDetailPage.tsx",
  );
  const { AssessmentsManagementPage: Management } = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/pages/AssessmentsManagementPage.tsx",
  );
  const { PlacementResultsPage: Results } = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/pages/PlacementResultsPage.tsx",
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const question = {
    questionId: 5,
    skillAreaId: 1,
    type: "SingleChoice",
    level: "Elementary",
    content: "She ___ a student.",
    points: 1.25,
    stage: 1,
    order: 1,
    hasAudio: false,
    allowedPlays: 0,
    options: [
      { id: 1, content: "is", isCorrect: true },
      { id: 2, content: "are", isCorrect: false },
    ],
  };
  const detail = {
    id: 17,
    title: "Original English placement title",
    description: "Read the instructions in English.",
    purpose: "Placement",
    status: "Draft",
    bankId: 3,
    programName: "English Program",
    timeLimitMinutes: 30,
    maxAttempts: 1,
    elementaryThreshold: 40,
    intermediateThreshold: 70,
    isStaged: false,
    branchThreshold: 50,
    questions: [question],
    createdAt: "2026-10-27T00:00:00Z",
    updatedAt: "2026-10-27T00:00:00Z",
  };
  client.setQueryData(["coord-assessments", "Placement", "All", "All", 1], {
    items: [detail],
    pageNumber: 1,
    pageSize: 20,
    totalCount: 1,
    totalPages: 1,
  });
  client.setQueryData(["coord-assessment", 17], detail);
  client.setQueryData(["skill-areas"], [{ id: 1, name: "Reading" }]);
  client.setQueryData(["coord-placement-overview", "HasResult", "", "All", null, 1], {
    items: [
      {
        studentId: 8,
        fullName: "English Learner",
        email: "learner@example.test",
        status: "Completed",
        assessmentTitle: detail.title,
        percent: 75.125,
        hasResult: true,
        attemptId: 123,
        totalScore: 75.125,
        maxScore: 100,
        testedAt: detail.updatedAt,
      },
    ],
    summary: {
      totalStudents: 1,
      completedCount: 1,
      inProgressCount: 0,
      notStartedCount: 0,
      resultCount: 1,
    },
    totalPages: 1,
    totalCount: 1,
    pageNumber: 1,
  });
  const original = structuredClone(detail);
  const render = (Component, path, route) =>
    renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(
          MemoryRouter,
          { initialEntries: [path] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: route,
              element: React.createElement(Component),
            }),
          ),
        ),
      ),
    );
  for (const lang of ["en", "vi"]) {
    await runtime.changeLanguage(lang);
    const detailHtml = render(
      Detail,
      "/assessments/17",
      "/assessments/:assessmentId",
    );
    assert.ok(detailHtml.includes(question.content));
    assert.ok(detailHtml.includes("Reading"));
    assert.ok(detailHtml.includes(detail.description));
    assert.ok(detailHtml.includes(">is</span>"));
    assert.ok(
      detailHtml.includes(runtime.translate("assessments:answersHidden")),
    );
    assert.ok(detailHtml.includes(runtime.translate("assessments:publish")));
    const management = render(
      Management,
      "/assessments?preview=1&bank=Practice",
      "/assessments",
    );
    assert.ok(
      management.includes(
        runtime.translate("assessments:catalog.title").replaceAll("&", "&amp;"),
      ),
    );
    assert.ok(
      management.includes(
        runtime
          .translate("assessments:catalog.bankPracticeTitle")
          .replaceAll("&", "&amp;"),
      ),
    );
    assert.ok(
      management.includes(
        runtime.translate("assessments:catalog.reviewStatus.Approved"),
      ),
    );
    assert.ok(
      management.includes("Listen! The school choir ___ in the auditorium"),
    );
    const results = render(Results, "/results", "/results");
    assert.ok(results.includes("English Learner"));
    assert.ok(results.includes(formatting.formatPercentageValue(75.125)));
    assert.ok(
      results.includes(runtime.translate("assessments:progress.Completed")),
    );
    assert.ok(
      results.includes(
        runtime
          .translate("assessments:resultsView.summaryHelp")
          .replaceAll("&", "&amp;"),
      ),
    );
    assert.ok(
      ![management, detailHtml, results].some((html) =>
        html.includes("assessments:"),
      ),
    );
  }
  assert.deepEqual(detail, original);
  client.clear();
  await runtime.changeLanguage("en");
});

test("semantic notices and evidence quantities resolve in the current language while API details stay intact", async () => {
  const { formatUiMessage, normalizeUiError } = await vite.ssrLoadModule(
    "/src/shared/i18n/message.tsx",
  );
  const notice = { key: "assessments:createdFromBank", values: { count: 20 } };
  const percent = { key: "monitoring:ofRecorded", values: { percent: 75.125 } };
  const coded = normalizeUiError(
    Object.assign(new Error("Internal transport text"), { code: "HTTP_409" }),
    { key: "assessments:settingsFailed" },
  );
  const legacy = normalizeUiError(
    new Error("Keep this authored server explanation."),
    { key: "assessments:settingsFailed" },
  );
  const fallback = normalizeUiError(null, {
    key: "assessments:settingsFailed",
  });
  const missingQuestion = normalizeUiError(
    Object.assign(new Error("No question selected."), {
      code: "ASSESSMENT_QUESTION_MISSING",
    }),
    { key: "assessments:updateQuestionFailed" },
  );
  await runtime.changeLanguage("en");
  const english = formatUiMessage(notice);
  await runtime.changeLanguage("vi");
  assert.notEqual(formatUiMessage(notice), english);
  assert.ok(formatUiMessage(percent).includes("75,125%"));
  assert.equal(formatUiMessage(coded), runtime.translate("errors:conflict"));
  assert.equal(
    formatUiMessage(legacy),
    "Keep this authored server explanation.",
  );
  assert.equal(
    formatUiMessage(fallback),
    runtime.translate("assessments:settingsFailed"),
  );
  assert.equal(
    formatUiMessage(missingQuestion),
    runtime.translate("assessments:noQuestionSelected"),
  );
  await runtime.changeLanguage("en");
});

function leaves(object, prefix = "") {
  return Object.entries(object).flatMap(([key, value]) => {
    const name = prefix ? `${prefix}.${key}` : key;
    return typeof value === "string" ? [[name, value]] : leaves(value, name);
  });
}
test("catalogues have matching keys and interpolation; no empty or corrupted translations", async () => {
  const en = new Map(
    leaves(
      JSON.parse(
        await readFile(
          new URL("../src/shared/i18n/locales/en.json", import.meta.url),
          "utf8",
        ),
      ),
    ),
  );
  const vi = new Map(
    leaves(
      JSON.parse(
        await readFile(
          new URL("../src/shared/i18n/locales/vi.json", import.meta.url),
          "utf8",
        ),
      ),
    ),
  );
  assert.deepEqual([...vi.keys()].sort(), [...en.keys()].sort());
  for (const [key, value] of en) {
    const translated = vi.get(key);
    assert.ok(translated.trim(), key);
    assert.ok(
      !/\uFFFD|Ã[\u0080-\u00bf]|Â[\u0080-\u00bf]/.test(translated),
      key,
    );
    const params = (text) =>
      [...text.matchAll(/{{\s*([^{}]+)\s*}}/g)].map((match) => match[1]).sort();
    assert.deepEqual(params(translated), params(value), key);
  }
});

test("Vietnam business times round-trip without depending on the device timezone", async () => {
  const times = await vite.ssrLoadModule("/src/shared/utils/vietnamTime.ts");
  const originalTz = process.env.TZ;
  try {
    for (const zone of [
      "UTC",
      "America/Los_Angeles",
      "Asia/Tokyo",
      "Pacific/Auckland",
    ]) {
      process.env.TZ = zone;
      for (const language of ["en", "vi"]) {
        await runtime.i18n.changeLanguage(language);
        assert.equal(
          times.toVietnamDateTimeInput("2026-11-01T10:00:00Z"),
          "2026-11-01T17:00:00",
        );
        assert.equal(
          times.fromVietnamDateTimeInput("2026-11-01T17:00"),
          "2026-11-01T10:00:00.000Z",
        );
        assert.equal(
          times.fromVietnamDateTimeInput(
            times.toVietnamDateTimeInput("2026-11-01T17:30:45.123Z"),
          ),
          "2026-11-01T17:30:45.123Z",
        );
        assert.equal(
          dates.formatDateTime("2026-11-01T10:00:00Z"),
          "01/11/2026 17:00",
        );
        assert.equal(dates.formatDate("2026-11-01"), "01/11/2026");
        assert.equal(
          times.vietnamDate(new Date("2026-10-31T18:00:00Z")),
          "2026-11-01",
        );
      }
    }
    for (const invalid of [
      "",
      "not-a-date",
      "2026-02-30T10:00",
      "2026-11-01T25:00",
      "2026-11-01T10:60",
    ]) {
      assert.equal(times.fromVietnamDateTimeInput(invalid), null);
    }
  } finally {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
    await runtime.i18n.changeLanguage("en");
  }
});

test("assessment form enforces server bounds and preserves optional question drawing", async () => {
  const { validateAssessmentForm: validate } = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/assessmentForm.ts",
  );
  const valid = {
    title: "Original English test",
    timeLimit: 1,
    deadline: "2026-11-01T17:00",
    questionCount: 1,
    available: 8,
  };
  assert.deepEqual(validate(valid), {});
  assert.deepEqual(
    validate({ ...valid, timeLimit: 480, questionCount: "" }),
    {},
  );
  assert.deepEqual(
    validate({ ...valid, questionCount: 500, available: 800 }),
    {},
  );
  for (const timeLimit of [0, -1, 0.5, 481, NaN])
    assert.ok(validate({ ...valid, timeLimit }).timeLimit);
  for (const questionCount of [0, -1, 1.5, 9, NaN])
    assert.ok(validate({ ...valid, questionCount }).questionCount);
  assert.ok(
    validate({ ...valid, questionCount: 501, available: 800 }).questionCount,
  );
  assert.ok(validate({ ...valid, title: " ", deadline: "invalid" }).title);
  assert.ok(validate({ ...valid, title: "x".repeat(256) }).title);
  assert.ok(validate({ ...valid, deadline: "2026-02-30T17:00" }).deadline);
  assert.equal(valid.title, "Original English test");
});

test("structured API validation follows language while legacy and unknown details are retained", async () => {
  const { normalizeApiError } = await vite.ssrLoadModule(
    "/src/shared/api/apiError.ts",
  );
  const error = normalizeApiError({
    isAxiosError: true,
    response: {
      status: 400,
      data: {
        message: "Validation failed.",
        errors: { HopeSchoolLink: ["Legacy reference limit"] },
        validationIssues: [
          {
            field: "HopeSchoolLink",
            code: "MaximumLengthValidator",
            message: "Legacy reference limit",
            parameters: { MaxLength: 255 },
          },
        ],
      },
    },
  });
  await runtime.i18n.changeLanguage("en");
  assert.equal(
    messages.getErrorMessage(error),
    "School reference must be 255 characters or fewer.",
  );
  await runtime.i18n.changeLanguage("vi");
  assert.equal(
    messages.getErrorMessage(error),
    "Mã hoặc liên kết tham chiếu của trường không được vượt quá 255 ký tự.",
  );
  assert.equal(error.fieldErrors.HopeSchoolLink[0], "Legacy reference limit");
  assert.equal(
    messages.getErrorMessage({
      message: "Specific policy detail",
      validationIssues: [
        {
          field: "OtherField",
          code: "PredicateValidator",
          message: "Specific policy detail",
        },
      ],
    }),
    "Specific policy detail",
  );
  assert.equal(
    messages.getErrorMessage({ code: "QUESTION_CHANGED", message: "legacy" }),
    "Câu hỏi đã thay đổi. Hãy tải lại bài kiểm tra trước khi chỉnh sửa.",
  );
  await runtime.i18n.changeLanguage("en");
});

test("selection validation describes the user action rather than numeric IDs", async () => {
  const issue = {
    field: "BankId",
    code: "GreaterThanValidator",
    message: "BankId must be greater than 0",
    parameters: { ComparisonValue: 0 },
  };
  await runtime.i18n.changeLanguage("en");
  assert.equal(
    messages.getErrorMessage({
      message: issue.message,
      validationIssues: [issue],
    }),
    "Select a question bank.",
  );
  assert.equal(
    runtime.i18n.t("assessments:questionSummary", { count: 1, minutes: 30 }),
    "1 question · 30 min",
  );
  await runtime.i18n.changeLanguage("vi");
  assert.equal(
    messages.getErrorMessage({
      message: issue.message,
      validationIssues: [issue],
    }),
    "Chọn ngân hàng câu hỏi.",
  );
  assert.equal(
    messages.getErrorMessage({
      message: "Keep server detail",
      validationIssues: [{ ...issue, field: "constructor" }],
    }),
    "Keep server detail",
  );
  await runtime.i18n.changeLanguage("en");
});

test("an untouched minute-level deadline retains server seconds and fractional precision", async () => {
  const { assessmentDeadlineForSave: save } = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/assessmentForm.ts",
  );
  const original = "2026-11-01T10:00:45.123456Z";
  assert.equal(save("2026-11-01T17:00", original), original);
  assert.equal(save("2026-11-01T17:01", original), "2026-11-01T10:01:00.000Z");
  assert.equal(save("", original), null);
});

test("invalid display timestamps cannot crash timezone formatting or invent a date", () => {
  assert.equal(dates.formatDate("not-a-date"), "");
  assert.equal(dates.formatDateTime(new Date(NaN)), "");
  assert.equal(dates.formatTime("not-a-date"), "");
});

test("Hope Rep distinguishes account activation from enrollment and preserves user content and filter contracts", async () => {
  const { default: Dashboard } = await vite.ssrLoadModule(
    "/src/features/hope-school/pages/HopeSchoolDashboardPage.tsx",
  );
  const { default: Students } = await vite.ssrLoadModule(
    "/src/features/hope-school/pages/HopeSchoolStudentsPage.tsx",
  );
  const { default: Classes } = await vite.ssrLoadModule(
    "/src/features/hope-school/pages/HopeSchoolClassesPage.tsx",
  );
  const { AuthProvider } = await vite.ssrLoadModule(
    "/src/features/auth/AuthContext.tsx",
  );
  const display = await vite.ssrLoadModule(
    "/src/features/hope-school/display.ts",
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const user = {
    id: 99,
    fullName: "Hope Representative",
    role: "HopeSchoolRepresentative",
    status: "Active",
  };
  const render = (Component, path = "/hope-school-rep") =>
    renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(
          MemoryRouter,
          { initialEntries: [path] },
          React.createElement(
            AuthProvider,
            {
              restore: false,
              initialSession: {
                isAuthenticated: true,
                user,
                accessToken: "synthetic",
              },
            },
            React.createElement(Component),
          ),
        ),
      ),
    );
  client.setQueryData(["hope-school", 99, "summary"], {
    totalStudentsImported: 1234,
    activeStudentsCount: 1200,
    awaitingReviewStudentsCount: 34,
    assignedStudentsCount: 1000,
    unassignedStudentsCount: 234,
    totalBatchesSubmitted: 12,
    pendingBatchesCount: 2,
    approvedBatchesCount: 9,
    rejectedBatchesCount: 1,
    totalClassesCount: 36,
  });
  const learner = {
    studentId: 8,
    fullName: "Nguyễn Văn An — Original English Name",
    email: "learner@example.test",
    phone: "0901234567",
    accountStatus: "Pending",
    importBatchId: 91,
    importedAt: "2026-10-27T18:15:00Z",
    placements: [],
  };
  const paged = (items) => ({
    items,
    totalCount: items.length,
    totalPages: 1,
    pageNumber: 1,
    pageSize: 20,
  });
  client.setQueryData(
    ["hope-school", 99, "programs", "filter-options"],
    [
      {
        id: 1,
        name: "Hope English 2026",
        status: "Active",
        courses: [{ id: 11, name: "English Writing" }],
      },
    ],
  );
  client.setQueryData(
    [
      "hope-school",
      99,
      "students",
      "",
      "Unassigned",
      undefined,
      undefined,
      1,
      10,
    ],
    paged([learner]),
  );
  client.setQueryData(
    [
      "hope-school",
      99,
      "classes",
      "list",
      "",
      "All",
      undefined,
      undefined,
      1,
      10,
    ],
    paged([
      {
        classId: 41,
        className: "Original Class A1",
        status: "InProgress",
        courseId: 11,
        courseName: "English Writing",
        programId: 1,
        programName: "Original English Program",
        startDate: "2026-10-01",
        endDate: "2026-12-31",
        mentorName: "Original Mentor Name",
        hopeStudents: 3,
        activeEnrollments: 5,
        capacity: 20,
        heldSessions: 4,
        totalSessions: 10,
        schedule: [],
        nextSession: null,
      },
    ]),
  );
  for (const language of ["en", "vi"]) {
    await runtime.changeLanguage(language);
    const dashboard = render(Dashboard);
    assert.ok(
      dashboard.includes(runtime.translate("hopeRep:pendingActivation")),
    );
    // Four headline cards (spec); classes live in the schedule widget and their own page.
    assert.ok(!dashboard.includes(runtime.translate("hopeRep:classesScope")));
    assert.ok(dashboard.includes(runtime.translate("hopeRep:riskHeading")));
    assert.ok(dashboard.includes('href="/hope-school-rep/import"'));
    assert.ok(dashboard.includes(formatting.formatNumber(1234)));
    assert.ok(dashboard.includes("status=Unassigned"));
    const students = render(
      Students,
      "/hope-school-rep/students?status=Unassigned",
    );
    for (const authored of [learner.fullName, learner.email, learner.phone])
      assert.ok(students.includes(authored));
    // The placement filter is a tab group: the URL status must arrive pressed.
    const pressed = students.match(/aria-pressed="true"[^>]*>([^<]*)/);
    assert.ok(pressed, "a placement tab is pressed");
    assert.equal(
      pressed[1].trim(),
      runtime.translate("hopeRep:awaitingOption"),
    );
    assert.ok(students.includes(display.hopeAccountStatus("Pending")));
    assert.notEqual(
      display.hopeAccountStatus("Pending"),
      runtime.translate("imports:status.Pending"),
    );
    assert.ok(students.includes(dates.formatDate(learner.importedAt)));
    assert.equal(
      display.hopeAccountStatus("FutureAccountStatus"),
      "FutureAccountStatus",
    );
    const classes = render(Classes, "/hope-school-rep/classes");
    for (const authored of [
      "Original Class A1",
      "English Writing",
      "Original English Program",
      "Original Mentor Name",
    ])
      assert.ok(classes.includes(authored));
    assert.ok(classes.includes(display.hopeClassStatus("InProgress")));
    assert.ok(classes.includes('href="/hope-school-rep/classes/41"'));
    assert.ok(
      classes.includes(runtime.translate("hopeRep:classesFound", { count: 1 })),
    );
    assert.ok(!classes.includes(">classesFound<"));
  }
  client.clear();
  await runtime.changeLanguage("en");
});

test("import preview localizes structured issues including duplicate source rows, preserves unknown errors and student data", async () => {
  const { ImportPreviewTable } = await vite.ssrLoadModule(
    "/src/components/common/ImportWizard/ImportPreviewTable.tsx",
  );
  const { formatImportIssue } = await vite.ssrLoadModule(
    "/src/shared/i18n/importErrors.ts",
  );
  const { normalizeApiError } = await vite.ssrLoadModule(
    "/src/shared/api/apiError.ts",
  );
  const issues = [
    {
      field: "email",
      code: "IMPORT_EMAIL_DUPLICATE",
      message: "Legacy duplicate",
      parameters: { row: 2 },
    },
    { field: "phone", code: "IMPORT_PHONE_FORMAT", message: "Legacy phone" },
    { field: "custom", code: "FUTURE_RULE", message: "Original server detail" },
  ];
  const row = {
    rowNumber: 4,
    fullName: "Original Student",
    email: "learner@example.test",
    phone: "0901234567",
    isValid: false,
    errors: issues,
  };
  for (const lang of ["en", "vi"]) {
    await runtime.changeLanguage(lang);
    const html = renderToStaticMarkup(
      React.createElement(ImportPreviewTable, {
        fileName: "Original roster.xlsx",
        summary: { totalRows: 1, validCount: 0, errorCount: 1 },
        rows: [row],
        isConfirming: false,
        onBack: () => {},
      }),
    );
    for (const authored of [
      row.fullName,
      row.email,
      row.phone,
      "Original roster.xlsx",
      "Original server detail",
    ])
      assert.ok(html.includes(authored));
    assert.ok(html.includes(formatImportIssue(issues[0])));
    assert.ok(html.includes("2"));
    assert.ok(!html.includes("Legacy duplicate"));
    assert.equal(
      formatImportIssue({ message: "Legacy fallback" }),
      "Legacy fallback",
    );
    const error = normalizeApiError({
      isAxiosError: true,
      code: "ERR_BAD_REQUEST",
      response: {
        status: 400,
        data: {
          message: "Generic validation",
          validationIssues: [
            {
              field: "file",
              code: "IMPORT_FILE_HEADERS",
              message: "Original headers message",
              parameters: {},
            },
          ],
        },
      },
    });
    assert.equal(
      messages.getErrorMessage(error),
      runtime.translate("imports:validation.IMPORT_FILE_HEADERS"),
    );
  }
  await runtime.changeLanguage("en");
});

test("Hope Rep can cancel shared pending lists but cannot review them; historical feedback remains authored", async () => {
  const { default: Detail } = await vite.ssrLoadModule(
    "/src/features/student-imports/components/ImportBatchDetailView.tsx",
  );
  const { AuthProvider } = await vite.ssrLoadModule(
    "/src/features/auth/AuthContext.tsx",
  );
  const { Routes, Route } = await import("react-router-dom");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const user = {
    id: 99,
    fullName: "Representative",
    role: "HopeSchoolRepresentative",
    status: "Active",
  };
  const render = () =>
    renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/imports/91"] },
          React.createElement(
            AuthProvider,
            {
              restore: false,
              initialSession: {
                isAuthenticated: true,
                user,
                accessToken: "synthetic",
              },
            },
            React.createElement(
              Routes,
              null,
              React.createElement(Route, {
                path: "/imports/:id",
                element: React.createElement(Detail, { basePath: "/imports" }),
              }),
            ),
          ),
        ),
      ),
    );
  for (const language of ["en", "vi"]) {
    await runtime.changeLanguage(language);
    for (const status of ["Pending", "Approved", "Rejected", "Cancelled"]) {
      client.setQueryData(
        ["student-imports", "99:HopeSchoolRepresentative", "detail", 91],
        {
          id: 91,
          fileName: "Original workbook.xlsx",
          status,
          totalRecords: 1,
          submittedById: 42,
          submittedByName: "Other Representative",
          createdAt: "2026-10-27T18:15:00Z",
          updatedAt: "version-token",
          rejectionReason: "Please verify the original roster.",
          rows: [
            {
              id: 1,
              sourceRowNumber: 2,
              fullName: "Original Student",
              email: "student@example.test",
              phone: null,
              createdUserId: null,
            },
          ],
        },
      );
      const html = render();
      assert.ok(html.includes(runtime.translate(`imports:status.${status}`)));
      assert.ok(
        !html.includes(">" + runtime.translate("imports:approve") + "<"),
      );
      assert.ok(
        !html.includes(">" + runtime.translate("imports:reject") + "<"),
      );
      assert.equal(
        html.includes(
          ">" + runtime.translate("imports:cancelSubmission") + "<",
        ),
        status === "Pending",
      );
      if (status === "Rejected")
        assert.ok(html.includes("Please verify the original roster."));
      if (status === "Cancelled") {
        assert.ok(
          !html.includes(runtime.translate("imports:awaitingDecision")),
        );
        assert.ok(!html.includes(runtime.translate("imports:pendingApproval")));
        assert.ok(html.includes(runtime.translate("imports:closedNoAccounts")));
      }
    }
  }
  client.clear();
  await runtime.changeLanguage("en");
});

test("an import request retains a single distinct server detail under its translated title", async () => {
  const { default: ErrorNotice } = await vite.ssrLoadModule(
    "/src/features/student-imports/components/ImportRequestError.tsx",
  );
  await runtime.changeLanguage("vi");
  const html = renderToStaticMarkup(
    React.createElement(ErrorNotice, {
      error: {
        isAxiosError: true,
        response: {
          status: 400,
          data: {
            code: "HTTP_400",
            message: "General error",
            errors: { file: ["Original legacy detail"] },
          },
        },
      },
    }),
  );
  assert.ok(html.includes("Original legacy detail"));
  await runtime.changeLanguage("en");
});

test("a cancelled list in history shows cancellation time rather than an awaiting-review decision", async () => {
  const { default: List } = await vite.ssrLoadModule(
    "/src/features/student-imports/components/ImportBatchListView.tsx",
  );
  const { AuthProvider } = await vite.ssrLoadModule(
    "/src/features/auth/AuthContext.tsx",
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const user = {
    id: 99,
    fullName: "Representative",
    role: "HopeSchoolRepresentative",
    status: "Active",
  };
  const batch = {
    id: 91,
    fileName: "Original.xlsx",
    status: "Cancelled",
    totalRecords: 1,
    submittedById: 42,
    submittedByName: "Other Representative",
    createdAt: "2026-10-27T18:15:00Z",
    updatedAt: "2026-10-28T00:00:00Z",
  };
  client.setQueryData(
    [
      "student-imports",
      "99:HopeSchoolRepresentative",
      "list",
      {
        pageNumber: 1,
        pageSize: 20,
        status: "Cancelled",
        searchTerm: undefined,
      },
    ],
    {
      items: [batch],
      totalCount: 1,
      totalPages: 1,
      pageNumber: 1,
      pageSize: 20,
    },
  );
  for (const lang of ["en", "vi"]) {
    await runtime.changeLanguage(lang);
    const html = renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/imports?status=Cancelled&pageSize=20"] },
          React.createElement(
            AuthProvider,
            {
              restore: false,
              initialSession: {
                isAuthenticated: true,
                user,
                accessToken: "synthetic",
              },
            },
            React.createElement(List, { basePath: "/imports" }),
          ),
        ),
      ),
    );
    assert.ok(
      html.includes(
        runtime.translate("imports:cancelledAt", {
          date: dates.formatDateTime(batch.updatedAt),
        }),
      ),
    );
    assert.ok(
      !html
        .match(/<tbody[\s\S]*?<\/tbody>/)?.[0]
        .includes(runtime.translate("imports:awaitingReview")),
    );
    assert.ok(html.includes("Original.xlsx"));
  }
  client.clear();
  await runtime.changeLanguage("en");
});

test("CSV reports use the selected language, preserve row data and escape formula-like names and punctuation", async () => {
  const { buildImportReportCsv } = await vite.ssrLoadModule(
    "/src/features/student-imports/utils/importReport.ts",
  );
  const batch = {
    status: "Approved",
    rows: [
      {
        sourceRowNumber: 2,
        fullName: '=Original, "Name" #1',
        email: "student@example.test",
        phone: "0901234567",
        createdUserId: 8,
      },
      {
        sourceRowNumber: 3,
        fullName: "Existing Student",
        email: "existing@example.test",
        phone: null,
        createdUserId: null,
      },
    ],
  };
  for (const lang of ["en", "vi"]) {
    await runtime.changeLanguage(lang);
    const csv = buildImportReportCsv(batch);
    assert.ok(
      csv.startsWith('\uFEFF"' + runtime.translate("imports:csv.row") + '"'),
    );
    assert.ok(csv.includes('"\'=Original, ""Name"" #1"'));
    assert.ok(csv.includes('"0901234567"'));
    assert.ok(csv.includes('"student@example.test"'));
    assert.ok(csv.includes(runtime.translate("imports:csv.created")));
    assert.ok(csv.includes(runtime.translate("imports:csv.existing")));
    assert.ok(csv.includes(",8\n3,"));
  }
  await runtime.changeLanguage("en");
});

test("Hope Rep URL filters survive navigation and cannot combine unassigned students with enrollment scope", async () => {
  const f = await vite.ssrLoadModule(
    "/src/features/hope-school/filterState.ts",
  );
  const raw = new URLSearchParams(
    "status=Unassigned&programId=1&courseId=11&page=2&search=Original",
  );
  const state = f.readHopeStudentFilters(raw);
  assert.equal(state.programId, undefined);
  assert.equal(state.courseId, undefined);
  assert.equal(state.scopeConflict, true);
  assert.ok(raw.has("courseId"));
  const normalized = f.updateHopeFilters(raw, { status: "Unassigned" });
  assert.equal(normalized.has("programId"), false);
  assert.equal(normalized.has("courseId"), false);
  assert.equal(normalized.has("page"), false);
  assert.equal(normalized.get("search"), "Original");
  const classes = new URLSearchParams(
    "status=Completed&programId=1&courseId=11&search=Original&page=2&pageSize=20",
  );
  const before = f.readHopeClassFilters(classes);
  for (const lang of ["en", "vi"]) {
    await runtime.changeLanguage(lang);
    assert.deepEqual(
      f.readHopeClassFilters(new URLSearchParams(classes.toString())),
      before,
    );
  }
  assert.equal(before.page, 2);
  assert.equal(before.status, "Completed");
  assert.equal(before.courseId, 11);
  // A course only narrows its own program; without a program it is ignored.
  assert.equal(
    f.readHopeClassFilters(new URLSearchParams("courseId=11")).courseId,
    undefined,
  );
  const invalid = f.readHopeClassFilters(
    new URLSearchParams("status=Draft&page=-4&pageSize=999&programId=x"),
  );
  assert.equal(invalid.page, 1);
  assert.equal(invalid.pageSize, 10);
  assert.equal(invalid.status, "All");
  assert.equal(invalid.programId, undefined);
  await runtime.changeLanguage("en");
});

test("known import errors translate without parsing English while unknown details remain intact", async () => {
  const { normalizeApiError } = await vite.ssrLoadModule(
    "/src/shared/api/apiError.ts",
  );
  for (const lang of ["en", "vi"]) {
    await runtime.changeLanguage(lang);
    const missing = normalizeApiError({
      isAxiosError: true,
      response: {
        status: 404,
        data: {
          message: 'Entity "ImportBatch" (999) was not found.',
          code: "IMPORT_BATCH_NOT_FOUND",
        },
      },
    });
    assert.equal(
      messages.getErrorMessage(missing),
      runtime.translate("imports:batchNotFound"),
    );
    assert.equal(
      messages.getErrorMessage({
        code: "IMPORT_ACCESS_DENIED",
        message: "Original permission detail",
      }),
      runtime.translate("imports:accessDenied"),
    );
    assert.equal(
      messages.getErrorMessage({
        code: "IMPORT_EMAIL_EXISTS",
        message: "Server conflict",
      }),
      runtime.translate("imports:validation.listEmailExists"),
    );
    assert.equal(
      messages.getErrorMessage({
        validationIssues: [
          {
            field: "file",
            code: "IMPORT_FILE_HEADERS",
            message: "Legacy header",
            parameters: { Column: 2 },
          },
        ],
      }),
      runtime.translate("imports:validation.headersColumn", {
        column: 2,
        header: "Email *",
      }),
    );
    assert.equal(
      messages.getErrorMessage({
        code: "FUTURE_RULE",
        message: "Original unknown detail",
      }),
      "Original unknown detail",
    );
    const one = runtime.translate("imports:submittedSummary", {
      name: "Original name",
      relative: "…",
      time: "…",
      count: 1,
    });
    assert.ok(!one.includes("1 students"));
    assert.ok(one.includes("Original name"));
    assert.ok(
      !runtime
        .translate("imports:approvedNew", { created: 1 })
        .includes("Outbox"),
    );
  }
  await runtime.changeLanguage("en");
});

test("merged notification detail translates controls while preserving authored messages and safe destinations", async () => {
  const { NotificationDetailModal } = await vite.ssrLoadModule(
    "/src/features/notifications/components/NotificationDetailModal.tsx",
  );
  const helpers = await vite.ssrLoadModule(
    "/src/features/notifications/utils/notificationHelpers.tsx",
  );
  const notification = {
    id: 27,
    type: "Enrollment",
    title: "Original English title",
    content: "Original English learning update",
    isRead: false,
    createdAt: "2026-10-27T18:15:00Z",
    linkUrl: "/hope-school-rep/students",
  };
  const render = (linkUrl) =>
    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(NotificationDetailModal, {
          open: true,
          notification: { ...notification, linkUrl },
          onClose() {},
          onMarkAsRead() {},
        }),
      ),
    );
  for (const language of ["en", "vi"]) {
    await runtime.changeLanguage(language);
    const html = render(notification.linkUrl);
    for (const key of [
      "markRead",
      "close",
      "goToPage",
      "messageContent",
      "sent",
      "unread",
    ]) {
      assert.ok(html.includes(runtime.translate(`notifications:${key}`)), key);
    }
    assert.ok(html.includes(notification.title));
    assert.ok(html.includes(notification.content));
    assert.ok(html.includes("28/10/2026"));
    assert.equal(
      helpers.getNotificationTypeLabel("Enrollment"),
      runtime.translate("notifications:types.enrollment"),
    );
    assert.ok(
      render("javascript:alert(1)").includes(
        runtime.translate("notifications:unsupportedLink"),
      ),
    );
    assert.ok(
      !render("javascript:alert(1)").includes(
        runtime.translate("notifications:goToPage"),
      ),
    );
    assert.ok(
      render("https://example.test/update").includes(
        runtime.translate("notifications:unsupportedLink"),
      ),
    );
    assert.ok(
      !render("https://example.test/update").includes(
        runtime.translate("notifications:goToPage"),
      ),
    );
  }
  assert.equal(helpers.isSafeInternalRoute("//example.test"), false);
  assert.equal(
    helpers.isSafeInternalRoute("https://example.test/update"),
    false,
  );
  assert.equal(helpers.isSafeInternalRoute("javascript:alert(1)"), false);
  await runtime.changeLanguage("en");
});

test("merged notification bell keeps its translated unread count without losing the popover trigger", async () => {
  const { NotificationPopover } = await vite.ssrLoadModule(
    "/src/features/notifications/components/NotificationPopover.tsx",
  );
  const { AuthProvider } = await vite.ssrLoadModule(
    "/src/features/auth/AuthContext.tsx",
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const render = () =>
    renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            AuthProvider,
            { restore: false, initialSession: null },
            React.createElement(NotificationPopover, { unreadCount: 3 }),
          ),
        ),
      ),
    );
  for (const language of ["en", "vi"]) {
    await runtime.changeLanguage(language);
    const html = render();
    assert.ok(
      html.includes(
        runtime.translate("navigation:notificationsCount", { count: 3 }),
      ),
    );
    assert.ok(html.includes('aria-haspopup="dialog"'));
    assert.ok(html.includes('aria-expanded="false"'));
  }
  client.clear();
  await runtime.changeLanguage("en");
});
