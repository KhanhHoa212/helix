// Real routed pages with isolated synthetic HTTP data. Never writes production data.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const root = new URL("..", import.meta.url);
const origin = "http://127.0.0.1:4220";
const output = join(tmpdir(), "helix-class-fixes-browser-20261014");
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4220",
    "--strictPort",
  ],
  {
    cwd: root,
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: "ignore",
  },
);
const stamp = "2026-10-14T08:00:00Z";
const classes = Array.from({ length: 21 }, (_, i) => ({
  id: i + 1,
  name: `Class ${i + 1}`,
  courseId: 2,
  courseName: "Foundation English",
  programId: 1,
  programName: "Hope English",
  programStatus: "Active",
  courseStatus: "Active",
  status: "Upcoming",
  capacity: 30,
  mentorId: 7,
  mentorName: "Test Mentor",
  mentor: { id: 7, fullName: "Test Mentor", email: "mentor@example.test" },
  startDate: "2026-12-01",
  endDate: "2027-03-01",
  scheduleSlots: [],
  schedulePattern: null,
  activeEnrollmentsCount: 10,
  sessionsCount: 105,
  upcomingSessionsCount: 105,
  completedSessionsCount: 0,
  cancelledSessionsCount: 0,
  nonCancelledSessionsCount: 105,
  upcomingSessions: [],
  hasDeliveryStarted: false,
  canReassignMentor: true,
  canGenerateSessions: false,
  canRebuildSessions: false,
  canDeletePermanently: false,
  createdAt: stamp,
  updatedAt: stamp,
}));
const sessions = Array.from({ length: 105 }, (_, i) => ({
  id: i + 40,
  classId: 1,
  className: "Class 1",
  mentorId: 7,
  mentorName: "Test Mentor",
  title: `Reading session ${i + 1}`,
  sessionDate: "2026-12-01",
  startTime: "17:00:00",
  endTime: "18:00:00",
  status: "Upcoming",
  updatedAt: stamp,
}));
const materialFixtures = ["Pdf", "Docx", "Video", "Link"].map(
  (fileType, index) => ({
    id: index + 1,
    title:
      index === 0
        ? "Reading comprehension ".repeat(10).trim()
        : `Lesson ${fileType}`,
    description:
      "An accessible resource description that must remain readable on narrow workspaces. ".repeat(
        3,
      ),
    fileType,
    skillAreaId: 1,
    skillAreaName: "Reading",
    level: "Beginner",
    classId: 1,
    uploadedBy: 7,
    createdAt: stamp,
  }),
);
const paged = (items, url) => {
  const pageNumber = Number(url.searchParams.get("pageNumber") || 1);
  const pageSize = Number(url.searchParams.get("pageSize") || 20);
  return {
    items: items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
    pageNumber,
    pageSize,
    totalCount: items.length,
    totalPages: Math.max(1, Math.ceil(items.length / pageSize)),
  };
};
let browser;
const errors = [];
const reactWarnings = [];
const measurements = [];
const checks = [];
async function open(route, role = "Mentor", width = 1440) {
  const page = await browser.newPage({
    locale: "en-GB",
    viewport: { width, height: 1000 },
    reducedMotion: "reduce",
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.localStorage.setItem("helix.ui.language.v1", "en");
  });
  page.on("console", (msg) => {
    if (
      msg.type() === "error" &&
      !msg.text().startsWith("Failed to load resource:")
    )
      reactWarnings.push(msg.text());
  });
  await page.route("https://fonts.googleapis.com/**", (r) =>
    r.fulfill({ contentType: "text/css", body: "" }),
  );
  await page.route("**/*microsoft_signalr*.js*", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: "export const LogLevel={Warning:3}; export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){return {on(){},onreconnected(){},start(){return Promise.resolve()},stop(){return Promise.resolve()}}}}",
    }),
  );
  await page.route("**/api/**", async (r) => {
    const url = new URL(r.request().url());
    const endpoint = url.pathname;
    if (!endpoint.startsWith("/api/")) return r.continue();
    if (endpoint === "/api/auth/refresh")
      return r.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "synthetic",
          user: {
            id: 7,
            role,
            status: "Active",
            fullName: "Class Review",
            email: "review@example.test",
          },
        },
      });
    if (endpoint.endsWith("unread-count"))
      return r.fulfill({ json: { count: 0 } });
    if (endpoint === "/api/classes")
      return r.fulfill({ json: paged(classes, url) });
    if (/^\/api\/classes\/\d+$/.test(endpoint)) {
      const item = classes.find(
        (c) => c.id === Number(endpoint.split("/").pop()),
      );
      return r.fulfill(
        item
          ? { json: item }
          : { status: 404, json: { message: "Class not found." } },
      );
    }
    if (endpoint === "/api/courses")
      return r.fulfill({
        json: paged(
          [
            {
              id: 2,
              name: "Foundation English",
              programId: 1,
              programName: "Hope English",
              status: "Active",
            },
          ],
          url,
        ),
      });
    if (endpoint === "/api/skillareas")
      return r.fulfill({ json: [{ id: 1, name: "Reading" }] });
    if (endpoint === "/api/sessions")
      return r.fulfill({ json: paged(sessions, url) });
    if (/^\/api\/sessions\/\d+$/.test(endpoint)) {
      const item = sessions.find(
        (s) => s.id === Number(endpoint.split("/").pop()),
      );
      return r.fulfill(
        item
          ? { json: item }
          : { status: 404, json: { message: "Session not found." } },
      );
    }
    if (endpoint === "/api/materials" && r.request().method() === "POST")
      return r.fulfill({
        status: 500,
        json: { message: "Upload failed; please retry." },
      });
    if (endpoint === "/api/materials")
      return r.fulfill({ json: paged(materialFixtures, url) });
    if (/^\/api\/sessions\/\d+\/materials$/.test(endpoint))
      return r.fulfill({
        json: materialFixtures.slice(0, 2).map((material) => ({
          material,
          displayOrder: 0,
          attachedAt: stamp,
        })),
      });
    if (endpoint === "/api/materiallibrary")
      return r.fulfill({
        json: {
          breadcrumbs: [],
          folders: paged([], url),
          files: paged(materialFixtures, url),
        },
      });
    if (endpoint.endsWith("/materials")) return r.fulfill({ json: [] });
    return r.fulfill({ json: paged([], url) });
  });
  await page.goto(origin + route);
  try {
    await page
      .getByRole("navigation", {
        name: "Primary navigation",
        exact: true,
        includeHidden: true,
      })
      .waitFor({ state: "attached" });
  } catch (error) {
    await page.screenshot({
      path: join(output, "failure.png"),
      fullPage: true,
    });
    console.error({
      route,
      url: page.url(),
      errors,
      text: await page.locator("body").innerText(),
    });
    throw error;
  }
  await page.waitForTimeout(500);
  return page;
}
async function measure(page, route, width) {
  await page.setViewportSize({ width, height: 1000 });
  await page.waitForTimeout(80);
  // Inspect the workspace itself, not the intentionally open mobile slot drawer.
  if (width < 1024 && route.includes("/mentor/classes/1/sessions/")) {
    const collapse = page.getByRole("button", {
      name: "Collapse slots",
      exact: true,
    });
    if (await collapse.isVisible()) await collapse.click();
  }
  const result = await page.evaluate(() => ({
    viewport: innerWidth,
    body: document.documentElement.scrollWidth,
    h1: [...document.querySelectorAll("h1")].map((n) => n.textContent),
  }));
  measurements.push({ route, width, ...result });
  assert.ok(
    result.body <= width + 1,
    `${route} at ${width}: body overflows (${result.body})`,
  );
  if (route.includes("view=materials") || route.includes("tab=materials")) {
    const clippedActions = await page
      .locator("table td button")
      .evaluateAll((buttons) =>
        buttons
          .filter((button) => {
            const buttonBounds = button.getBoundingClientRect();
            const cellBounds = button.closest("td").getBoundingClientRect();
            return (
              buttonBounds.left < cellBounds.left - 1 ||
              buttonBounds.right > cellBounds.right + 1
            );
          })
          .map(
            (button) => button.textContent || button.getAttribute("aria-label"),
          ),
      );
    assert.deepEqual(
      clippedActions,
      [],
      `${route} at ${width}: action overlaps adjacent columns`,
    );
  }
  if (route === "/coordinator/classes/1/sessions") {
    const clipped = await page.evaluate(() => {
      const list = document.querySelector('[role="list"]');
      const card = list?.parentElement?.parentElement;
      if (!card) return ["Missing session card"];
      const bounds = card.getBoundingClientRect();
      const candidates = [
        ...card.querySelectorAll('[role="listitem"] > *, button'),
      ].filter((n) => !n.closest('[role="tablist"]'));
      return candidates
        .filter((n) => {
          const r = n.getBoundingClientRect();
          return (
            r.width > 0 &&
            (r.left < bounds.left - 1 || r.right > bounds.right + 1)
          );
        })
        .map((n) => n.textContent);
    });
    assert.deepEqual(
      clipped,
      [],
      `Session card internally clips at ${width}: ${clipped}`,
    );
  }
}
try {
  await mkdir(output, { recursive: true });
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {
      /* startup */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({
    executablePath:
      process.env.HELIX_CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  const focused = process.argv.includes("--focused");
  const routes = focused
    ? []
    : [
        ["Coordinator", "/coordinator/classes"],
        ["Coordinator", "/coordinator/classes/1"],
        ["Coordinator", "/coordinator/classes/1/setup"],
        ["Coordinator", "/coordinator/classes/1/sessions"],
        ["Coordinator", "/coordinator/classes/1/students"],
        ["Mentor", "/mentor/classes"],
        ["Mentor", "/mentor/materials"],
        ["Mentor", "/mentor/classes/1?view=materials"],
        ["Mentor", "/mentor/classes/1?view=assignments"],
        ...["overview", "materials", "exercises", "students"].map((tab) => [
          "Mentor",
          `/mentor/classes/1/sessions/40?tab=${tab}`,
        ]),
      ];
  for (let index = 0; index < routes.length; index++) {
    const [role, route] = routes[index];
    const page = await open(route, role);
    console.log(`Checking ${route}`);
    for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
      await measure(page, route, width);
      if ([375, 1440].includes(width))
        await page.screenshot({
          path: join(output, `${index}-${width}.png`),
          fullPage: false,
        });
    }
    for (let width = 1440; width >= 375; width -= 20)
      await measure(page, route, width);
    await page.close();
  }
  if (!focused)
    checks.push(
      "13 routed page/tab cases (synthetic API) × 6 widths plus 54-step width sweeps; no body overflow",
    );
  const coordinator = await open("/coordinator/classes/1", "Coordinator", 375);
  assert.equal(
    await coordinator
      .getByRole("button", { name: "Back to classes", exact: true })
      .isVisible(),
    true,
  );
  const titleBounds = await coordinator.locator("h1").boundingBox();
  assert.ok(titleBounds.x >= 0 && titleBounds.x + titleBounds.width <= 375);
  // The current Class workspace keeps the occupancy meter in Students, not Overview.
  await coordinator
    .getByRole("button", { name: "Review students", exact: true })
    .click();
  await coordinator.getByText("Occupancy", { exact: true }).waitFor();
  const fills = await coordinator
    .locator('div[style*="width:"]')
    .evaluateAll((nodes) =>
      nodes
        .filter((n) => n.parentElement.classList.contains("rounded-full"))
        .map((n) => getComputedStyle(n).backgroundColor),
    );
  assert.ok(
    fills.length > 0 && fills.every((color) => color !== "rgba(0, 0, 0, 0)"),
    "Occupancy bars must have a defined visible fill",
  );
  checks.push(
    "Occupancy bars use defined semantic fills instead of transparent missing utilities",
  );
  await coordinator
    .getByRole("button", { name: "Back to classes", exact: true })
    .click();
  await coordinator
    .getByRole("button", { name: /^Class 1 Upcoming/ })
    .first()
    .waitFor();
  checks.push(
    "Mobile coordinator directory/detail/back handoff retains reachable class workspace",
  );
  await coordinator.close();
  const sessionCard = await open(
    "/coordinator/classes/1/sessions",
    "Coordinator",
    375,
  );
  await measure(sessionCard, "/coordinator/classes/1/sessions", 375);
  await sessionCard
    .getByRole("button", { name: "Add session", exact: true })
    .click();
  await sessionCard
    .getByRole("dialog", { name: "Add single session" })
    .waitFor();
  await sessionCard.keyboard.press("Escape");
  const statusTabs = sessionCard.getByRole("tablist", {
    name: "Filter sessions by status",
  });
  await statusTabs.getByRole("tab", { name: /^All/ }).focus();
  await sessionCard.keyboard.press("End");
  assert.equal(
    await statusTabs
      .getByRole("tab", { name: /^Cancelled/ })
      .getAttribute("aria-selected"),
    "true",
  );
  const filterBounds = await statusTabs
    .getByRole("tab", { name: /^Cancelled/ })
    .boundingBox();
  assert.ok(
    filterBounds.x >= 0 && filterBounds.x + filterBounds.width <= 375,
    "Keyboard focus must reveal the last horizontally scrollable status tab",
  );
  checks.push(
    "Mobile session card keeps Add session, row details/actions and scrollable status filters reachable without internal clipping",
  );
  await sessionCard.close();
  const originalClass = { ...classes[0] };
  Object.assign(classes[0], {
    name: "Reading and speaking workshop with a long class name "
      .repeat(5)
      .slice(0, 200),
    sessionsCount: 0,
    upcomingSessionsCount: 0,
    nonCancelledSessionsCount: 0,
  });
  const setup = await open("/coordinator/classes/1/setup", "Coordinator", 375);
  const longTitle = await setup.locator("h1").boundingBox();
  assert.ok(
    longTitle.x >= 0 && longTitle.x + longTitle.width <= 375,
    "Long Class title is clipped on mobile",
  );
  const generation = setup.locator("[data-setup-section]").last();
  await generation.scrollIntoViewIfNeeded();
  const generateBounds = await generation
    .getByRole("button", { name: "Generate sessions", exact: true })
    .boundingBox();
  assert.ok(
    generateBounds.x >= 0 && generateBounds.x + generateBounds.width <= 375,
    "Generation action is clipped inside the mobile Setup card",
  );
  await setup.screenshot({ path: join(output, "setup-generation-375.png") });
  checks.push(
    "Mobile Setup generation prerequisites and action fit the actual narrow card, including its lower sections",
  );
  await setup.close();
  Object.assign(classes[0], originalClass);
  const missing = await open("/mentor/classes/999?view=materials");
  await missing.getByRole("alert").waitFor();
  assert.ok(
    await missing.getByText("Class not found.", { exact: true }).isVisible(),
  );
  await missing
    .getByRole("button", { name: "Back to My Classes", exact: true })
    .click();
  checks.push(
    "Missing direct Class exposes error/retry/back instead of blank screen",
  );
  await missing.close();
  const myClasses = await open("/mentor/classes", "Mentor", 375);
  assert.ok(
    await myClasses.getByText("Students · page", { exact: true }).isVisible(),
  );
  assert.ok(
    await myClasses.getByText("Upcoming · page", { exact: true }).isVisible(),
  );
  await myClasses
    .getByRole("button", { name: "Next page", exact: true })
    .click();
  await myClasses.waitForTimeout(150);
  assert.ok(
    await myClasses.getByText("21 Classes", { exact: true }).isVisible(),
  );
  checks.push(
    "Class totals and page-local Student/Upcoming counts have explicit, consistent scopes",
  );
  await myClasses.close();
  const filter = await open("/mentor/classes/1?view=assignments&session=144");
  const sessionFilter = filter.getByRole("combobox", {
    name: "Filter by session",
  });
  await sessionFilter.waitFor();
  assert.equal(new URL(filter.url()).searchParams.get("session"), "144");
  assert.equal(await sessionFilter.inputValue(), "144");
  await filter
    .getByRole("button", { name: "Next session options", exact: true })
    .click();
  await filter.waitForTimeout(150);
  assert.equal(await sessionFilter.inputValue(), "144");
  assert.ok(await sessionFilter.locator('option[value="60"]').count());
  checks.push(
    "105-session class retains selected session #144 outside page 1 and paginates options",
  );
  await filter.close();
  const upload = await open("/mentor/classes/1?view=materials", "Mentor", 375);
  await upload
    .getByRole("button", { name: /Upload Material/ })
    .first()
    .click();
  const dialog = upload.getByRole("dialog", {
    name: "Upload Class Material",
    exact: true,
  });
  await dialog.waitFor();
  const input = dialog.getByLabel("Material Title", { exact: false });
  await input.fill("Keep this material title");
  for (let i = 0; i < 20; i++) {
    await upload.keyboard.press("Tab");
    assert.ok(
      await dialog.evaluate((n) => n.contains(document.activeElement)),
      "Focus escaped upload dialog",
    );
  }
  await upload.mouse.click(2, 2);
  assert.equal(await dialog.isVisible(), true);
  await upload.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await upload
    .getByRole("button", { name: /Upload Material/ })
    .first()
    .click();
  assert.equal(
    await upload
      .getByRole("dialog")
      .getByLabel("Material Title", { exact: false })
      .inputValue(),
    "Keep this material title",
  );
  await upload
    .getByRole("dialog")
    .getByLabel("Type", { exact: true })
    .selectOption("Link");
  await upload
    .getByRole("dialog")
    .getByLabel("External Resource URL", { exact: false })
    .fill("https://example.test/material");
  await upload
    .getByRole("dialog")
    .getByRole("button", { name: "Upload Material", exact: true })
    .click();
  await upload.waitForTimeout(250);
  assert.equal(
    await upload
      .getByRole("dialog")
      .getByLabel("Material Title", { exact: false })
      .inputValue(),
    "Keep this material title",
  );
  await upload.screenshot({ path: join(output, "upload-375.png") });
  const primaryButton = upload
    .getByRole("dialog")
    .getByRole("button", { name: "Upload Material", exact: true });
  const contrast = () =>
    primaryButton.evaluate((n) => {
      const luminance = (rgb) =>
        rgb
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number)
          .map((v) => v / 255)
          .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      const css = getComputedStyle(n);
      const a = luminance(css.color);
      const b = luminance(css.backgroundColor);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
  assert.ok(
    (await contrast()) >= 4.5,
    "Primary text must be readable on orange",
  );
  await primaryButton.hover();
  await upload.waitForTimeout(200);
  assert.ok(
    (await contrast()) >= 4.5,
    "Primary text must remain readable on hover",
  );
  checks.push(
    "Shared orange primary button text passes 4.5:1 both at rest and on hover",
  );
  checks.push(
    "Upload Modal traps focus, blocks backdrop/header interaction, supports Escape and retains input after failed save",
  );
  await upload.close();
  const sessionMaterials = await open(
    "/mentor/classes/1/sessions/40?tab=materials",
    "Mentor",
    375,
  );
  await sessionMaterials
    .getByRole("button", { name: "Attach material", exact: true })
    .first()
    .click();
  const picker = sessionMaterials.getByRole("dialog", {
    name: "Attach Class Material",
    exact: true,
  });
  await picker.waitFor();
  for (let i = 0; i < 8; i++) {
    await sessionMaterials.keyboard.press("Tab");
    assert.ok(await picker.evaluate((n) => n.contains(document.activeElement)));
  }
  await sessionMaterials.screenshot({
    path: join(output, "attach-material-375.png"),
  });
  await sessionMaterials.keyboard.press("Escape");
  await picker.waitFor({ state: "detached" });
  checks.push(
    "Session material picker also uses the shared top-layer Modal, focus trap and Escape close",
  );
  await sessionMaterials.close();
  const attendance = await open("/mentor/classes/1/sessions/40?tab=students");
  const selected = attendance.getByRole("button", {
    name: "This session",
    exact: true,
  });
  const other = attendance.getByRole("button", {
    name: "Student overview",
    exact: true,
  });
  await selected.waitFor();
  await other.hover();
  const appearance = (locator) =>
    locator.evaluate((n) => ({
      bg: getComputedStyle(n).backgroundColor,
      color: getComputedStyle(n).color,
    }));
  assert.notDeepEqual(await appearance(selected), await appearance(other));
  checks.push(
    "Attendance selected state remains distinct from hovered alternate view",
  );
  await attendance.close();
  for (const route of [
    "/mentor/classes/1?view=materials",
    "/mentor/classes/1/sessions/40?tab=materials",
    "/mentor/materials",
  ]) {
    const materialPage = await open(route, "Mentor", 375);
    const collapse = materialPage.getByRole("button", {
      name: "Collapse slots",
      exact: true,
    });
    if (await collapse.isVisible()) await collapse.click();
    const previews = materialPage.getByRole("button", {
      name: /^Preview file /,
    });
    await previews.first().waitFor();
    const targets = await previews.evaluateAll((nodes) =>
      nodes.map((n) => ({
        width: n.getBoundingClientRect().width,
        height: n.getBoundingClientRect().height,
      })),
    );
    assert.ok(
      targets.every((b) => b.width >= 32 && b.height >= 32),
      route + ": tap targets",
    );
    assert.ok(
      await materialPage
        .getByText(materialFixtures[0].title, { exact: true })
        .isVisible(),
    );
    if (route !== "/mentor/materials")
      assert.ok(
        await materialPage
          .getByText(materialFixtures[0].description, { exact: true })
          .first()
          .isVisible(),
      );
    await materialPage.screenshot({
      path: join(output, "material-" + encodeURIComponent(route) + "-375.png"),
      fullPage: true,
    });
    await materialPage.close();
  }
  checks.push(
    "Nonempty Class/session/library material rows preserve long titles and descriptions, all file formats and >=32px preview targets at 375px",
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(reactWarnings, []);
  await writeFile(
    join(output, focused ? "focused-results.json" : "results.json"),
    JSON.stringify({ checks, measurements, errors, reactWarnings }, null, 2),
  );
  console.log(JSON.stringify({ status: "passed", checks, output }, null, 2));
} finally {
  await browser?.close();
  server.kill();
}
