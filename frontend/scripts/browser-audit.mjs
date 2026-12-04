import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import pathModule from "node:path";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { chromium } from "playwright-core";

const root = pathModule.resolve(import.meta.dirname, "..");
const visualMode = process.argv.includes("--visual-capture")
  ? "capture"
  : process.argv.includes("--visual-compare")
    ? "compare"
    : null;
const visualBaselineDir = pathModule.join(root, "artifacts", "visual-baseline");
const visualActualDir = pathModule.join(root, "artifacts", "visual-actual");
const maximumVisualDifferenceRatio = 0.0001;
const port = 4174;
const origin = `http://127.0.0.1:${port}`;
const vite = spawn(
  process.execPath,
  [
    "./node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
    "--strictPort",
  ],
  {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: "ignore",
  },
);
const findings = {
  consoleErrors: [],
  pageErrors: [],
  overflow: [],
  accessibility: [],
  visual: [],
  checks: [],
};
const emptyPage = {
  items: [],
  pageNumber: 1,
  pageSize: 20,
  totalCount: 0,
  totalPages: 0,
};

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      if ((await fetch(origin)).ok) return;
    } catch {
      /* The server is still starting. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Vite did not start.");
}

function roleForPath(path) {
  if (path.startsWith("/admin")) return "Admin";
  if (path.startsWith("/coordinator")) return "Coordinator";
  if (path.startsWith("/mentor")) return "Mentor";
  if (path.startsWith("/hope-school")) return "HopeSchoolRepresentative";
  return "Student";
}

function screenshotName(routePath, width) {
  const routeName = routePath.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-");
  return `${routeName || "root"}-${width}.png`;
}

async function mockApi(page, role, authenticated = true) {
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (url.pathname === "/api/auth/refresh")
      return route.fulfill({
        json: authenticated
          ? {
              isAuthenticated: true,
              accessToken: "e2e-token",
              user: {
                id: 1,
                email: "audit@example.com",
                fullName: "Browser Audit",
                role,
                status: "Active",
              },
            }
          : { isAuthenticated: false },
      });
    if (url.pathname === "/api/auth/logout")
      return route.fulfill({ json: { message: "Signed out." } });
    if (url.pathname === "/api/coordinatordashboard")
      return route.fulfill({
        json: {
          asOfUtc: "2026-10-02T08:00:00Z",
          weekStart: "2026-09-28",
          weekEnd: "2026-10-04",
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
          weeklyActivity: Array.from({ length: 7 }, (_, day) => ({
            date: day < 3 ? `2026-09-${28 + day}` : `2026-10-0${day - 2}`,
            sessions: 0,
          })),
          enrollmentByProgram: [],
          programs: [],
          attention: [],
          attentionCounts: { all: 0, mentor: 0, schedule: 0, period: 0 },
        },
      });
    // The Admin dashboard shows the class assistant totals; without this an unmocked call would be a 404 console error.
    if (url.pathname === "/api/class-assistant/stats")
      return route.fulfill({
        json: {
          days: 30,
          conversations: 12,
          programsCreated: 3,
          coursesCreated: 5,
          classesCreated: 7,
          completionRate: 0.58,
          averageResponseSeconds: 2.4,
          aiErrors: 1,
          inputTokens: 18200,
          outputTokens: 2100,
          thumbsUp: 9,
          thumbsDown: 1,
          positiveRate: 0.9,
        },
      });
    if (url.pathname === "/api/class-assistant/report")
      return route.fulfill({
        json: {
          days: 30,
          periodStart: "2026-11-04T17:00:00Z",
          summary: {
            days: 30,
            conversations: 12,
            programsCreated: 3,
            coursesCreated: 5,
            classesCreated: 7,
            completionRate: 0.58,
            averageResponseSeconds: 2.4,
            aiErrors: 1,
            inputTokens: 18200,
            outputTokens: 2100,
            thumbsUp: 9,
            thumbsDown: 1,
            positiveRate: 0.9,
          },
          previous: {
            days: 30,
            conversations: 8,
            programsCreated: 1,
            coursesCreated: 2,
            classesCreated: 4,
            completionRate: 0.5,
            averageResponseSeconds: 3.1,
            aiErrors: 2,
            inputTokens: 12000,
            outputTokens: 1500,
            thumbsUp: 4,
            thumbsDown: 2,
            positiveRate: 0.66,
          },
          daily: [
            {
              date: "2026-12-01",
              conversationsStarted: 2,
              programsCreated: 1,
              coursesCreated: 0,
              classesCreated: 1,
              turns: 6,
              failedTurns: 1,
            },
            {
              date: "2026-12-02",
              conversationsStarted: 0,
              programsCreated: 0,
              coursesCreated: 0,
              classesCreated: 0,
              turns: 0,
              failedTurns: 0,
            },
          ],
          byModel: [
            {
              path: "Agent",
              model: "gemini-2.5-flash",
              promptVersion: "class-assistant-agent-v2",
              turns: 6,
              succeeded: 5,
              successRate: 0.83,
              averageLatencySeconds: 2.4,
              p95LatencySeconds: 4.8,
              inputTokens: 18200,
              outputTokens: 2100,
              averageToolHops: 2.5,
              fallbackModelTurns: 0,
            },
          ],
          errors: [{ errorCode: "ASSISTANT_AI_TIMEOUT", count: 1 }],
          feedback: { thumbsUp: 9, thumbsDown: 1, positiveRate: 0.9 },
          metricsSince: "2026-12-01T03:00:00Z",
        },
      });
    if (url.pathname === "/api/class-assistant/report/users")
      return route.fulfill({
        json: {
          items: [
            {
              userId: 2,
              fullName: "Coordinator One",
              role: "Coordinator",
              conversations: 5,
              programsCreated: 1,
              coursesCreated: 1,
              classesCreated: 2,
              turns: 14,
              failedTurns: 1,
              thumbsUp: 3,
              thumbsDown: 0,
              lastUsedAt: "2026-12-02T03:00:00Z",
            },
          ],
          pageNumber: 1,
          pageSize: 10,
          totalCount: 1,
          totalPages: 1,
        },
      });
    if (url.pathname === "/api/learningprofiles/me")
      return route.fulfill({
        json: {
          id: 1,
          studentId: 1,
          learningGoals: "",
          selfAssessedLevel: "Beginner",
          targetSkills: "[1]",
          deviceAvailability: '["Laptop"]',
          isCompleted: false,
        },
      });
    if (url.pathname.endsWith("/options"))
      return route.fulfill({
        json: { classes: [], mentors: [], skillAreas: [] },
      });
    if (
      url.pathname === "/api/classes/available-mentors" ||
      url.pathname.startsWith("/api/lookups/") ||
      url.pathname === "/api/skillareas"
    )
      return route.fulfill({ json: [] });
    if (
      /\/api\/(users|auditlogs|programs|courses|classes|sessions|materials|assignments|submissions|student-imports)$/.test(
        url.pathname,
      )
    )
      return route.fulfill({ json: emptyPage });
    if (
      /\/materials$|\/attachments$|\/attendance\/sessions\//.test(url.pathname)
    )
      return route.fulfill({ json: [] });
    return route.fulfill({
      status: 404,
      json: { title: "Not found", status: 404 },
    });
  });
}

async function mockFailure(page, status) {
  let refreshCount = 0;
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (url.pathname === "/api/auth/refresh") {
      refreshCount += 1;
      const authenticated = status !== 401 || refreshCount === 1;
      return route.fulfill({
        json: authenticated
          ? {
              isAuthenticated: true,
              accessToken: "failure-test-token",
              user: {
                id: 1,
                email: "admin@example.com",
                fullName: "Failure Test",
                role: "Admin",
                status: "Active",
              },
            }
          : { isAuthenticated: false },
      });
    }
    if (url.pathname === "/api/users")
      return route.fulfill({
        status,
        json: {
          title: `Failure ${status}`,
          detail: `Handled ${status} response.`,
          status,
        },
      });
    return route.fulfill({ json: emptyPage });
  });
}

let browser;
try {
  if (visualMode) {
    await fs.mkdir(
      visualMode === "capture" ? visualBaselineDir : visualActualDir,
      { recursive: true },
    );
  }
  await waitForServer();
  browser = await chromium.launch({
    headless: true,
    executablePath:
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  });
  const allRoutes = [
    "/welcome",
    "/login",
    "/admin",
    "/admin/users",
    "/admin/import-reviews",
    "/admin/audit",
    "/admin/ai-reports/academic-assistant",
    "/admin/ai-reports",
    "/admin/ai-reports/practice-conversation",
    "/coordinator",
    "/coordinator/import-reviews",
    "/coordinator/programs",
    "/coordinator/programs/1",
    "/coordinator/programs/1/courses",
    "/coordinator/courses",
    "/coordinator/courses/1",
    "/coordinator/courses/1/classes",
    "/coordinator/classes",
    "/coordinator/classes/1",
    "/coordinator/classes/1/setup",
    "/coordinator/classes/1/sessions",
    "/coordinator/classes/1/schedule",
    "/coordinator/classes/1/mentor",
    "/coordinator/sessions",
    "/mentor",
    "/mentor/classes",
    "/mentor/session",
    "/mentor/materials",
    "/mentor/assignments",
    "/mentor/grading",
    "/student",
    "/student/courses",
    "/student/proficiency",
    "/student/sessions",
    "/student/assignments",
    "/hope-school-rep",
    "/hope-school-rep/import",
    "/hope-school-rep/import/history",
  ];
  const allViewports = [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 360, height: 800 },
  ];
  const routes = process.env.AUDIT_PATH ? [process.env.AUDIT_PATH] : allRoutes;
  const viewports = process.env.AUDIT_WIDTH
    ? allViewports.filter(
        ({ width }) => width === Number(process.env.AUDIT_WIDTH),
      )
    : allViewports;
  for (const path of routes) {
    for (const viewport of viewports) {
      const context = await browser.newContext({
        viewport,
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      await mockApi(page, roleForPath(path), path !== "/login");
      page.on("console", (message) => {
        if (message.type() === "error")
          findings.consoleErrors.push(
            `${path} ${viewport.width}: ${message.text()}`,
          );
      });
      page.on("pageerror", (error) =>
        findings.pageErrors.push(`${path} ${viewport.width}: ${error.message}`),
      );
      await page.goto(`${origin}${path}`, { waitUntil: "networkidle" });
      const result = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        overflowingElements: [...document.querySelectorAll("body *")]
          .filter((item) => {
            const rect = item.getBoundingClientRect();
            return (
              rect.right > document.documentElement.clientWidth + 1 ||
              rect.left < -1
            );
          })
          .slice(0, 5)
          .map((item) => {
            const rect = item.getBoundingClientRect();
            return `${item.tagName.toLowerCase()}.${item.className || "(no-class)"}[${Math.round(rect.left)},${Math.round(rect.right)},${Math.round(rect.width)}]`;
          }),
        unnamedButtons: [...document.querySelectorAll("button")].filter(
          (item) =>
            !item.textContent.trim() &&
            !item.getAttribute("aria-label") &&
            !item.getAttribute("title"),
        ).length,
        unlabeledControls: [
          ...document.querySelectorAll(
            'input:not([type="hidden"]), select, textarea',
          ),
        ].filter(
          (item) =>
            !item.labels?.length &&
            !item.getAttribute("aria-label") &&
            !item.getAttribute("aria-labelledby"),
        ).length,
      }));
      if (result.scrollWidth > result.clientWidth + 1)
        findings.overflow.push(
          `${path} ${viewport.width}: ${result.scrollWidth}px in ${result.clientWidth}px (${result.overflowingElements.join(", ")})`,
        );
      if (result.unnamedButtons || result.unlabeledControls)
        findings.accessibility.push(
          `${path} ${viewport.width}: ${result.unnamedButtons} unnamed buttons, ${result.unlabeledControls} unlabeled controls`,
        );
      if (visualMode) {
        const filename = screenshotName(path, viewport.width);
        const screenshot = await page.screenshot({
          fullPage: true,
          animations: "disabled",
        });
        const outputPath = pathModule.join(
          visualMode === "capture" ? visualBaselineDir : visualActualDir,
          filename,
        );
        await fs.writeFile(outputPath, screenshot);
        if (visualMode === "compare") {
          try {
            const baseline = await fs.readFile(
              pathModule.join(visualBaselineDir, filename),
            );
            const expected = PNG.sync.read(baseline);
            const actual = PNG.sync.read(screenshot);
            if (
              expected.width !== actual.width ||
              expected.height !== actual.height
            ) {
              findings.visual.push(
                `${path} ${viewport.width}: dimensions changed from ${expected.width}x${expected.height} to ${actual.width}x${actual.height}`,
              );
            } else {
              const difference = new PNG({
                width: expected.width,
                height: expected.height,
              });
              const differentPixels = pixelmatch(
                expected.data,
                actual.data,
                difference.data,
                expected.width,
                expected.height,
                { threshold: 0.1 },
              );
              const differenceRatio =
                differentPixels / (expected.width * expected.height);
              if (differenceRatio > maximumVisualDifferenceRatio) {
                await fs.writeFile(
                  pathModule.join(visualActualDir, `${filename}.diff.png`),
                  PNG.sync.write(difference),
                );
                findings.visual.push(
                  `${path} ${viewport.width}: ${(differenceRatio * 100).toFixed(4)}% pixels changed`,
                );
              }
            }
          } catch (error) {
            findings.visual.push(
              `${path} ${viewport.width}: baseline unavailable (${error.code || error.message})`,
            );
          }
        }
      }
      await context.close();
    }
  }
  findings.checks.push(
    `${routes.length} routes at ${viewports.map(({ width }) => width).join(", ")} pixels`,
  );
  if (visualMode) findings.checks.push(`Visual ${visualMode}`);

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await mockApi(page, "Student", false);
  await page.goto(`${origin}/student`, { waitUntil: "networkidle" });
  if (!page.url().endsWith("/login"))
    findings.pageErrors.push(
      "Unauthenticated route did not redirect to login.",
    );
  findings.checks.push("Unauthenticated redirect");
  await context.close();

  for (const status of [400, 403, 404, 409]) {
    const failureContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const failurePage = await failureContext.newPage();
    await mockFailure(failurePage, status);
    await failurePage.goto(`${origin}/admin/users`, {
      waitUntil: "networkidle",
    });
    const alert = failurePage.getByRole("alert");
    if (
      !(await alert.count()) ||
      !(await alert
        .textContent()
        .then((value) => value.includes(`Handled ${status} response.`)))
    )
      findings.pageErrors.push(
        `${status} response did not render the shared error state.`,
      );
    await failureContext.close();
  }
  findings.checks.push("Shared 400, 403, 404, and 409 error states");

  const expiredContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const expiredPage = await expiredContext.newPage();
  await mockFailure(expiredPage, 401);
  await expiredPage.goto(`${origin}/admin/users`, { waitUntil: "networkidle" });
  await expiredPage.waitForURL("**/login");
  findings.checks.push("401 refresh failure redirects to login");
  await expiredContext.close();

  const modalContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const modalPage = await modalContext.newPage();
  await mockApi(modalPage, "Coordinator");
  await modalPage.goto(`${origin}/coordinator/programs`, {
    waitUntil: "networkidle",
  });
  await modalPage.getByRole("button", { name: "Create program" }).click();
  const programName = modalPage.getByLabel("Program name");
  await programName.type("Focus remains stable", { delay: 10 });
  if (
    (await programName.inputValue()) !== "Focus remains stable" ||
    !(await programName.evaluate(
      (element) => element === document.activeElement,
    ))
  )
    findings.pageErrors.push(
      "Modal input lost focus while typing after a state update.",
    );
  findings.checks.push("Modal input focus remains stable while typing");
  await modalContext.close();

  const timetableContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const timetablePage = await timetableContext.newPage();
  await mockApi(timetablePage, "Student");
  await timetablePage.goto(`${origin}/student/timetable`, {
    waitUntil: "networkidle",
  });
  if (
    !(await timetablePage
      .locator('[data-testid="timetable-desktop"]')
      .count()) ||
    !(await timetablePage.locator('[data-testid="timetable-mobile"]').count())
  )
    findings.pageErrors.push(
      "Weekly timetable did not render its desktop and mobile schedule boards.",
    );
  findings.checks.push("Weekly timetable desktop and mobile boards");
  await timetableContext.close();

  console.log(JSON.stringify(findings, null, 2));
  if (
    findings.consoleErrors.length ||
    findings.pageErrors.length ||
    findings.overflow.length ||
    findings.accessibility.length ||
    findings.visual.length
  )
    process.exitCode = 1;
} finally {
  await browser?.close();
  vite.kill();
}
