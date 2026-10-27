// Two real tabs in one browser context sharing the HttpOnly refresh cookie.
// Synthetic accounts/API only; verifies cross-tab session convergence.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright-core";

const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4203";
const vite = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4203",
    "--strictPort",
  ],
  {
    cwd: root,
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: "ignore",
  },
);

const stamp = "2026-10-21T05:00:00Z";
const accounts = {
  "mentor@example.test": {
    id: 11,
    email: "mentor@example.test",
    fullName: "Test Mentor",
    role: "Mentor",
    token: "test-token-mentor",
  },
  "coordinator@example.test": {
    id: 22,
    email: "coordinator@example.test",
    fullName: "Test Coordinator",
    role: "Coordinator",
    token: "test-token-coordinator",
  },
};
let active = null;
const errors = [];
const records = [];
const pageOf = (items, pageSize) => ({
  items,
  pageNumber: 1,
  pageSize,
  totalCount: items.length,
  totalPages: items.length ? 1 : 0,
});
const overview = {
  asOfUtc: stamp,
  weekStart: "2026-10-19",
  weekEnd: "2026-10-25",
  activeProgramsCount: 1,
  draftProgramsCount: 0,
  operationalClassesCount: 1,
  assignedClassesCount: 1,
  classesNeedingSetupCount: 0,
  preparationClassesCount: 0,
  preparation: [],
  sessionsThisWeek: 1,
  sessionsToday: 1,
  activeEnrollmentSeats: 12,
  weeklyActivity: [{ date: "2026-10-21", sessions: 1 }],
  enrollmentByProgram: [{ name: "Test program", seats: 12 }],
  programs: [{ id: 1, name: "Test program", enrolled: 12, capacity: 30 }],
  attention: [],
};
const agendaItem = {
  id: 11,
  classId: 7,
  className: "Test Foundation 01",
  mentorId: 11,
  mentorName: "Test Mentor",
  sessionDate: "2026-10-21",
  startTime: "18:00:00",
  endTime: "19:30:00",
  status: "Upcoming",
  meetingLink: null,
  createdAt: stamp,
  updatedAt: stamp,
};
const importItem = {
  id: 9,
  fileName: "Test intake.csv",
  status: "Pending",
  totalRecords: 5,
  submittedById: 2,
  submittedByName: "Test Representative",
  createdAt: stamp,
  updatedAt: stamp,
};
const sessionOf = (account) => ({
  isAuthenticated: true,
  accessToken: account.token,
  user: {
    id: account.id,
    email: account.email,
    fullName: account.fullName,
    role: account.role,
    status: "Active",
  },
});
const workspace = (page, role) =>
  page.locator(`[aria-label="${role} workspace"]`);

async function attachRoutes(page, options) {
  page.on("pageerror", (error) =>
    errors.push(`${options.name}: ${error.message}`),
  );
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname;
    if (!endpoint.startsWith("/api/")) return route.continue();

    if (endpoint === "/api/auth/login") {
      const body = JSON.parse(request.postData() || "{}");
      const account = accounts[String(body.email || "").toLowerCase()];
      if (!account)
        return route.fulfill({
          status: 401,
          json: {
            success: false,
            message: "Invalid credentials.",
            errors: [],
          },
        });
      active = account;
      return route.fulfill({
        json: sessionOf(account),
        headers: {
          "set-cookie": `refreshToken=${account.role}; Path=/; HttpOnly`,
        },
      });
    }
    if (endpoint === "/api/auth/refresh") {
      if (options.forceUnauthenticated)
        return route.fulfill({ json: { isAuthenticated: false } });
      return route.fulfill({
        json: active ? sessionOf(active) : { isAuthenticated: false },
      });
    }
    if (endpoint === "/api/auth/logout") {
      active = null;
      return route.fulfill({
        json: { success: true },
        headers: {
          "set-cookie": "refreshToken=; Path=/; Max-Age=0",
        },
      });
    }
    if (endpoint.endsWith("/negotiate"))
      return route.fulfill({
        status: 503,
        body: "Hub disabled in browser audit",
      });

    const auth = (await request.allHeaders()).authorization;
    if (
      endpoint === "/api/coordinatordashboard" ||
      endpoint === "/api/sessions" ||
      endpoint === "/api/student-imports"
    )
      records.push({ page: options.name, endpoint, auth });

    if (endpoint === "/api/coordinatordashboard") {
      if (options.failOverviewUnauthorizedOnce) {
        options.failOverviewUnauthorizedOnce = false;
        return route.fulfill({
          status: 401,
          json: { success: false, message: "Unauthorized.", errors: [] },
        });
      }
      return route.fulfill({ json: overview });
    }
    if (endpoint === "/api/sessions")
      return route.fulfill({ json: pageOf([agendaItem], 5) });
    if (endpoint === "/api/student-imports")
      return route.fulfill({ json: pageOf([importItem], 5) });
    if (endpoint.endsWith("/unread-count"))
      return route.fulfill({ json: { count: 0 } });
    return route.fulfill({
      json: { items: [], totalCount: 0, totalPages: 0, count: 0 },
    });
  });
}

async function signIn(page, email) {
  await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  await page.locator('input[type="email"]').fill(email);
  await page
    .locator('input[autocomplete="current-password"]')
    .fill("Test-Password-1");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

let browser;
let context;
let tabA;
let tabB;
try {
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {
      /* Wait for isolated Vite. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.HELIX_CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
  });
  context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });

  tabA = await context.newPage();
  const tabAOptions = { name: "tabA" };
  await attachRoutes(tabA, tabAOptions);
  await tabA.goto(`${origin}/welcome`);
  await tabA.getByRole("button", { name: "Sign in", exact: true }).click();
  await signIn(tabA, "mentor@example.test");
  await tabA.waitForURL("**/mentor");
  await workspace(tabA, "Mentor").waitFor();

  // Tab B opens while the shared cookie still belongs to the mentor account,
  // but its refresh is invalidated server-side so the sign-in form appears.
  tabB = await context.newPage();
  const tabBOptions = { name: "tabB", forceUnauthenticated: true };
  await attachRoutes(tabB, tabBOptions);
  await tabB.goto(`${origin}/welcome`);
  await tabB.getByRole("button", { name: "Sign in", exact: true }).click();
  await tabB.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  tabBOptions.forceUnauthenticated = false;
  assert.equal(
    await workspace(tabA, "Mentor").count(),
    1,
    "Tab A keeps its session while tab B shows the sign-in form",
  );

  await signIn(tabB, "coordinator@example.test");
  await tabB.waitForURL("**/coordinator");

  // Tab A must learn about the replacement sign-in instead of acting as Mentor.
  await tabA.waitForURL("**/coordinator");
  await workspace(tabA, "Coordinator").waitFor();
  assert.equal(await workspace(tabA, "Mentor").count(), 0);
  await tabA.getByText("Switched accounts.", { exact: false }).waitFor();

  // A stale tab whose cookie changed without an announcement is caught by the
  // refresh path: no retry with the wrong token, it adopts the new identity.
  active = accounts["mentor@example.test"];
  tabAOptions.failOverviewUnauthorizedOnce = true;
  await tabA.getByRole("button", { name: "Refresh", exact: true }).click();
  await tabA.waitForURL("**/mentor");
  await workspace(tabA, "Mentor").waitFor();
  await tabB.waitForURL("**/mentor");
  await workspace(tabB, "Mentor").waitFor();

  assert.ok(
    records.some(
      (record) =>
        record.page === "tabA" &&
        record.endpoint === "/api/coordinatordashboard" &&
        record.auth === "Bearer test-token-coordinator",
    ),
    "Tab A loads coordinator data only with the coordinator token",
  );
  assert.ok(
    !records.some(
      (record) =>
        record.page === "tabA" &&
        record.endpoint === "/api/coordinatordashboard" &&
        record.auth === "Bearer test-token-mentor",
    ),
    "Tab A must never call coordinator data with the stale mentor token",
  );

  // Signing out in one tab ends the shared session in every tab.
  await tabA.locator('button[aria-controls="role-menu"]').click();
  await tabA.getByRole("button", { name: "Sign out", exact: true }).click();
  await tabA.waitForURL("**/welcome");
  await tabB.waitForURL("**/welcome");
  await tabB
    .getByText("You were signed out in another tab.", { exact: true })
    .waitFor();

  assert.deepEqual(errors, []);
  console.log(
    "Auth multi-tab browser audit passed: shared-session convergence, stale-token replacement, cross-tab sign-out.",
  );
} catch (error) {
  const snapshots = [];
  for (const page of [tabA, tabB]) {
    if (!page || page.isClosed()) continue;
    snapshots.push({
      url: page.url(),
      text: (await page.locator("body").innerText()).slice(0, 1200),
      workspace: await page
        .locator("[aria-label$='workspace']")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("aria-label")),
        ),
    });
  }
  console.error({ pageErrors: errors, records, snapshots });
  throw error;
} finally {
  await context?.close();
  await browser?.close();
  vite.kill();
}
