// Routed frontend regression checks. All HTTP responses are isolated fixtures; no database writes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

export async function installFixtures(context) {
  const state = {
    failClasses: false,
    failAssignments: false,
    failQueue: false,
    empty: false,
    many: false,
    requests: [],
  };
  const classes = [
    {
      id: 2,
      name: "Foundation B2",
      courseName: "English B2",
      programName: "English for opportunity",
      status: "InProgress",
      capacity: 30,
      activeEnrollmentsCount: 24,
      mentorId: 7,
    },
    {
      id: 3,
      name: "Communication A2",
      courseName: "English A2",
      programName: "English for opportunity",
      status: "InProgress",
      capacity: 25,
      activeEnrollmentsCount: 18,
      mentorId: 7,
    },
    {
      id: 4,
      name: "Academic writing",
      courseName: "English C1",
      programName: "University preparation",
      status: "Upcoming",
      capacity: 25,
      activeEnrollmentsCount: 12,
      mentorId: 7,
    },
  ];
  const assignments = [
    {
      id: 11,
      classId: 2,
      title: "Reading comprehension — Unit 4",
      status: "Published",
      skillAreaName: "Reading",
      submissionCount: 18,
      pendingGradingCount: 6,
      hasInteractiveExercise: true,
    },
    {
      id: 12,
      classId: 2,
      title: "Writing: an opinion essay",
      status: "Published",
      skillAreaName: "Writing",
      submissionCount: 12,
      pendingGradingCount: 4,
      hasInteractiveExercise: false,
    },
    {
      id: 13,
      classId: 2,
      title: "Grammar practice — present perfect",
      status: "Draft",
      skillAreaName: "Grammar",
      submissionCount: 0,
      pendingGradingCount: 0,
      hasInteractiveExercise: true,
    },
    {
      id: 14,
      classId: 2,
      title: "Vocabulary review — Unit 3",
      status: "Closed",
      skillAreaName: "Vocabulary",
      submissionCount: 24,
      pendingGradingCount: 0,
      hasInteractiveExercise: true,
    },
    {
      id: 15,
      classId: 3,
      title: "Communication assessment",
      status: "Published",
      skillAreaName: "Speaking",
      submissionCount: 0,
      pendingGradingCount: 0,
    },
  ].map((item) => ({
    ...item,
    className: classes.find((c) => c.id === item.classId).name,
    maxScore: 10,
    deadline: "2030-10-18T16:59:00Z",
    updatedAt: "2026-10-18T01:00:00Z",
  }));
  const paged = (items, params) => {
    const pageNumber = Number(params.get("pageNumber") || 1),
      pageSize = Number(params.get("pageSize") || 20);
    return {
      items: items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
      pageNumber,
      pageSize,
      totalCount: items.length,
      totalPages: Math.max(1, Math.ceil(items.length / pageSize)),
    };
  };
  await context.route("**/*microsoft_signalr*.js*", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "export const HubConnectionState={Disconnected:0,Connected:1}; export const LogLevel={Warning:3}; export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){return {on(){},onreconnected(){},start(){return Promise.resolve()},stop(){return Promise.resolve()}}}}",
    }),
  );
  await context.route("**/api/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      endpoint = url.pathname,
      params = url.searchParams;
    if (!endpoint.startsWith("/api/")) return route.continue();
    state.requests.push(url);
    const fail = (message) => route.fulfill({ status: 503, json: { message } });
    let json = paged([], params);
    if (endpoint === "/api/auth/refresh")
      json = {
        isAuthenticated: true,
        accessToken: "synthetic",
        user: {
          id: 7,
          role: "Mentor",
          status: "Active",
          fullName: "Mentor review",
          email: "mentor@example.invalid",
        },
      };
    else if (endpoint.endsWith("unread-count")) json = { count: 0 };
    else if (endpoint === "/api/classes") {
      if (state.failClasses) return fail("Class list unavailable");
      assert.equal(
        params.get("mentorId"),
        "7",
        "Class directory must be mentor-scoped",
      );
      const items = state.empty
        ? []
        : state.many
          ? Array.from({ length: 25 }, (_, i) => ({
              ...classes[0],
              id: i + 2,
              name: `Foundation group ${i + 1}`,
            }))
          : classes;
      json = paged(
        items.filter((c) =>
          `${c.name} ${c.courseName}`
            .toLowerCase()
            .includes((params.get("search") || "").toLowerCase()),
        ),
        params,
      );
    } else if (/^\/api\/classes\/\d+$/.test(endpoint)) {
      json = classes.find((c) => c.id === Number(endpoint.split("/").pop()));
      if (!json)
        return route.fulfill({
          status: 404,
          json: { message: "Class not found" },
        });
    } else if (endpoint === "/api/assignments") {
      if (state.failAssignments) return fail("Assignment list unavailable");
      assert.ok(
        params.has("classId") || params.has("assignmentId"),
        "Never fetch an unscoped assignment directory",
      );
      let items = assignments;
      if (params.has("assignmentId"))
        items = items.filter(
          (a) => a.id === Number(params.get("assignmentId")),
        );
      else {
        items = items.filter(
          (a) => a.classId === Number(params.get("classId")),
        );
        if (state.many && Number(params.get("classId")) === 2)
          items = Array.from({ length: 25 }, (_, i) => ({
            ...items[0],
            id: i + 100,
            title: `Reading practice ${i + 1}`,
          }));
        items = items.filter((a) =>
          a.title
            .toLowerCase()
            .includes((params.get("search") || "").toLowerCase()),
        );
      }
      json = paged(state.empty ? [] : items, params);
    } else if (endpoint === "/api/submissions") {
      if (state.failQueue) return fail("Submission queue unavailable");
      assert.equal(params.get("assignmentId"), "11");
      json = paged(
        [
          {
            id: 21,
            assignmentId: 11,
            studentId: 3,
            studentName: "Alex Nguyen",
            attemptNumber: 1,
            submittedAt: "2026-10-18T02:00:00Z",
            status: "Submitted",
            currentGrade: null,
            updatedAt: "2026-10-18T03:00:00Z",
          },
        ],
        params,
      );
    }
    await route.fulfill({ json });
  });
  return state;
}

async function run() {
  const origin = "http://127.0.0.1:4255",
    output = join(tmpdir(), "helix-grading-directory");
  const server = spawn(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "--host",
      "127.0.0.1",
      "--port",
      "4255",
      "--strictPort",
    ],
    { cwd: new URL("..", import.meta.url), stdio: "ignore" },
  );
  let browser;
  try {
    await mkdir(output, { recursive: true });
    let ready = false;
    for (let i = 0; i < 80; i++) {
      try {
        if ((await fetch(origin)).ok) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.ok(ready, "Test server must start");
    browser = await chromium.launch({
      executablePath:
        process.env.HELIX_CHROME_PATH ||
        "C:/Program Files/Google/Chrome/Application/chrome.exe",
      headless: true,
    });
    for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
      const context = await browser.newContext({
          viewport: { width, height: 950 },
        }),
        page = await context.newPage(),
        errors = [];
      await installFixtures(context);
      page.setDefaultTimeout(10000);
      page.on("pageerror", (error) => errors.push(error.message));
      const checkLayout = async (stage) => {
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
          `${stage}: no horizontal overflow at ${width}px`,
        );
        assert.equal(
          await page
            .getByRole("navigation", { name: "Pagination", exact: true })
            .count(),
          0,
          "No unnecessary pagination for <=10 entries",
        );
        await page.screenshot({
          path: join(output, `${stage}-${width}.png`),
          fullPage: true,
        });
      };
      await page.goto(origin + "/mentor/grading");
      await page
        .getByRole("list", { name: "Grading classes", exact: true })
        .waitFor();
      await checkLayout("classes");
      const classSearch = page.getByRole("searchbox", {
        name: "Search classes",
        exact: true,
      });
      await classSearch.fill("Communication");
      await page
        .getByRole("heading", { name: "Communication A2", exact: true })
        .waitFor();
      await page
        .getByRole("heading", { name: "Foundation B2", exact: true })
        .waitFor({ state: "hidden" });
      await classSearch.fill("");
      await page
        .getByRole("heading", { name: "Foundation B2", exact: true })
        .waitFor();
      await page
        .getByRole("listitem")
        .filter({
          has: page.getByRole("heading", {
            name: "Foundation B2",
            exact: true,
          }),
        })
        .getByRole("button", { name: "View assignments", exact: true })
        .click();
      await page
        .getByRole("list", { name: "Class assignments", exact: true })
        .waitFor();
      assert.equal(
        await page
          .getByText("Communication assessment", { exact: true })
          .count(),
        0,
        "Other classes must not leak into the directory",
      );
      assert.equal(
        await page
          .getByRole("button", { name: "Not published", exact: true })
          .isDisabled(),
        true,
      );
      await checkLayout("assignments");
      const assignmentSearch = page.getByRole("searchbox", {
        name: "Search assignments",
        exact: true,
      });
      await assignmentSearch.fill("Writing");
      await page
        .getByRole("heading", {
          name: "Writing: an opinion essay",
          exact: true,
        })
        .waitFor();
      await page
        .getByText("Reading comprehension — Unit 4", { exact: true })
        .waitFor({ state: "hidden" });
      await assignmentSearch.fill("");
      await page
        .getByRole("heading", {
          name: "Reading comprehension — Unit 4",
          exact: true,
        })
        .waitFor();
      await page
        .getByRole("listitem")
        .filter({
          has: page.getByRole("heading", {
            name: "Reading comprehension — Unit 4",
            exact: true,
          }),
        })
        .getByRole("button", { name: "View submissions", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Review & grade", exact: true })
        .waitFor();
      assert.equal(new URL(page.url()).searchParams.get("classId"), "2");
      await checkLayout("submissions");
      await page
        .getByRole("navigation", { name: "Grading navigation", exact: true })
        .getByRole("button", { name: "Foundation B2", exact: true })
        .click();
      await page
        .getByRole("list", { name: "Class assignments", exact: true })
        .waitFor();
      await page
        .getByRole("navigation", { name: "Grading navigation", exact: true })
        .getByRole("button", { name: "Classes", exact: true })
        .click();
      await page
        .getByRole("listitem")
        .filter({
          has: page.getByRole("heading", {
            name: "Communication A2",
            exact: true,
          }),
        })
        .getByRole("button", { name: "View assignments", exact: true })
        .click();
      await page
        .getByRole("heading", { name: "Communication assessment", exact: true })
        .waitFor();
      assert.equal(
        await page
          .getByRole("heading", {
            name: "Reading comprehension — Unit 4",
            exact: true,
          })
          .count(),
        0,
      );
      await page.goto(origin + "/mentor/grading?assignmentId=11");
      await page
        .getByRole("button", { name: "Review & grade", exact: true })
        .waitFor();
      await page.waitForURL((url) => url.searchParams.get("classId") === "2");
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        `PASS ${width}px: mentor classes → scoped assignments → submissions, search, draft lock, back navigation, class switch and legacy link`,
      );
    }
    const context = await browser.newContext({
        viewport: { width: 1280, height: 950 },
      }),
      state = await installFixtures(context),
      page = await context.newPage();
    const open = (query) => page.goto(origin + "/mentor/grading" + query);
    state.failClasses = true;
    await open("");
    await page.getByText("Class list unavailable", { exact: true }).waitFor();
    state.failClasses = false;
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await page
      .getByRole("list", { name: "Grading classes", exact: true })
      .waitFor();
    state.failAssignments = true;
    await open("?classId=2");
    await page
      .getByText("Assignment list unavailable", { exact: true })
      .waitFor();
    state.failAssignments = false;
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await page
      .getByRole("list", { name: "Class assignments", exact: true })
      .waitFor();
    state.failQueue = true;
    await open("?classId=2&assignmentId=11");
    await page
      .getByText("Submission queue unavailable", { exact: true })
      .waitFor();
    state.failQueue = false;
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await page
      .getByRole("button", { name: "Review & grade", exact: true })
      .waitFor();
    for (const query of [
      "?classId=3&assignmentId=11",
      "?assignmentId=bad",
      "?classId=-2&assignmentId=11",
      "?assignmentId=9999",
    ]) {
      state.requests.length = 0;
      await open(query);
      await page
        .getByRole("heading", {
          name: /Invalid assignment selection|Assignment not found/,
        })
        .waitFor();
      assert.equal(
        state.requests.filter((url) => url.pathname === "/api/submissions")
          .length,
        0,
        "Invalid context must not request a submission queue",
      );
    }
    await open("?classId=bad");
    await page
      .getByRole("heading", { name: "Invalid class", exact: true })
      .waitFor();
    await open("?classId=9999");
    await page.getByText("Class not found", { exact: true }).waitFor();
    state.empty = true;
    await open("");
    await page
      .getByRole("heading", { name: "No assigned classes", exact: true })
      .waitFor();
    await open("?classId=2");
    await page
      .getByRole("heading", { name: "No assignments yet", exact: true })
      .waitFor();
    state.empty = false;
    state.many = true;
    for (const query of ["", "?classId=2"]) {
      await open(query);
      await page
        .getByRole("navigation", { name: "Pagination", exact: true })
        .waitFor();
      await page
        .getByRole("button", { name: "Next page", exact: true })
        .click();
      await page.getByText(/Showing 11–20 of/).waitFor();
      await page
        .getByRole("searchbox", {
          name: query ? "Search assignments" : "Search classes",
          exact: true,
        })
        .fill(query ? "Reading practice 1" : "Foundation group 1");
      await page.getByText(/Showing 1–10 of/).waitFor();
      const pageSize = page.getByRole("combobox", {
        name: "Items per page",
        exact: true,
      });
      assert.equal(await pageSize.inputValue(), "10");
      await pageSize.selectOption("20");
      await page.getByText(/Showing 1–11 of/).waitFor();
      await pageSize.selectOption("10");
      await page.getByText(/Showing 1–10 of/).waitFor();
      await page
        .getByRole("button", { name: "Next page", exact: true })
        .click();
      await page.getByText(/Showing 11–11 of/).waitFor();
      await pageSize.selectOption("20");
      await page.getByText(/Showing 1–11 of/).waitFor();
    }
    await context.close();
    console.log(
      "PASS error/retry/empty states, invalid IDs, mismatched class, missing records, scoped server pagination and filter resets",
    );
    console.log(`Screenshots: ${output}`);
  } finally {
    await browser?.close();
    server.kill();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await run();
