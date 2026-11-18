// UI regression tests with intercepted APIs, not a live storage/database test.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
const output = path.resolve("artifacts/material-library");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath:
    process.env.HELIX_CHROME_PATH ||
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const paged = (items, pageNumber = 1, totalCount = items.length) => ({
  items,
  pageNumber,
  pageSize: 20,
  totalCount,
  totalPages: Math.ceil(totalCount / 20),
});
try {
  for (const role of ["Mentor", "Coordinator"]) {
    for (const width of [375, 1440]) {
      const context = await browser.newContext({
        locale: "en-GB",
        viewport: { width, height: 950 },
      });
      await context.addInitScript(() =>
        localStorage.setItem("helix.ui.language.v1", "en"),
      );
      const page = await context.newPage();
      await page.route("**/hubs/**", (route) => route.abort());
      const errors = [];
      const requests = [];
      const folders = [{ id: 1, name: "Grade 4", parentId: null }];
      let uploaded = false;
      let fail = false;
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route("**/api/**", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (!url.pathname.startsWith("/api/")) return route.continue();
        const json = (data) => route.fulfill({ json: data });
        if (url.pathname === "/api/auth/refresh")
          return json({
            isAuthenticated: true,
            accessToken: "mock",
            user: {
              id: 7,
              role,
              fullName: "Library reviewer",
              email: "review@example.invalid",
              status: "Active",
            },
          });
        if (url.pathname === "/api/skillareas")
          return json([{ id: 1, name: "Reading" }]);
        if (
          url.pathname === "/api/materiallibrary/folders" &&
          request.method() === "POST"
        ) {
          const input = request.postDataJSON();
          requests.push(input);
          const id = input.id ?? folders.length + 1;
          if (input.id)
            folders.find((folder) => folder.id === input.id).name = input.name;
          else folders.push({ id, name: input.name, parentId: input.parentId });
          return json({ id });
        }
        if (
          url.pathname.startsWith("/api/materiallibrary/folders/") &&
          request.method() === "DELETE"
        ) {
          const id = Number(url.pathname.split("/").at(-1));
          folders.splice(
            folders.findIndex((folder) => folder.id === id),
            1,
          );
          return route.fulfill({ status: 204 });
        }
        if (url.pathname === "/api/materials" && request.method() === "POST") {
          assert.ok(request.postData().includes('name="Shared"'));
          uploaded = true;
          return json({ id: 42, title: "Practice.pdf", folderId: null });
        }
        if (url.pathname === "/api/materiallibrary") {
          if (fail)
            return route.fulfill({
              status: 503,
              json: { message: "Library temporarily unavailable." },
            });
          const folderId = Number(url.searchParams.get("folderId")) || null;
          const shared = url.searchParams.get("shared") === "true";
          return json({
            breadcrumbs: folderId
              ? folders.filter((folder) => folder.id === folderId)
              : [],
            folders: paged(
              shared && role === "Mentor"
                ? []
                : folders.filter((folder) => folder.parentId === folderId),
            ),
            files: paged(
              uploaded && !folderId
                ? [
                    {
                      id: 42,
                      title: "Practice.pdf",
                      skillAreaName: "Reading",
                      fileType: "Pdf",
                    },
                  ]
                : [],
            ),
          });
        }
        return json([]);
      });
      const route = `/${role.toLowerCase()}/materials`;
      await page.goto(origin + route);
      await page
        .getByRole("button", { name: "New folder", exact: true })
        .click();
      await page.getByRole("textbox", { name: "Folder name" }).fill("Unit 1");
      await page
        .getByRole("button", { name: "Save folder", exact: true })
        .click();
      await page.getByRole("button", { name: "Unit 1", exact: true }).waitFor();
      assert.equal(requests[0].shared, role === "Coordinator");
      await page.getByRole("button", { name: "Unit 1", exact: true }).click();
      await page
        .getByRole("heading", { name: "This folder is empty" })
        .waitFor();
      await page
        .getByRole("button", { name: "All folders", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Rename Unit 1", exact: true })
        .click();
      await page.getByRole("textbox", { name: "Folder name" }).fill("Unit 2");
      await page
        .getByRole("button", { name: "Save folder", exact: true })
        .click();
      await page.getByRole("button", { name: "Unit 2", exact: true }).waitFor();
      await page
        .getByRole("button", { name: "Delete folder Unit 2", exact: true })
        .click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Delete", exact: true })
        .click();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      assert.equal(folders.length, 1);
      await page
        .getByRole("button", { name: "Upload file", exact: true })
        .click();
      await page.locator('input[type="file"]').setInputFiles({
        name: "Practice.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4\nTest"),
      });
      await page.getByRole("combobox", { name: "Skill area" }).click();
      await page.getByRole("option", { name: "Reading", exact: true }).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Upload file", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Practice.pdf", exact: true })
        .waitFor();
      if (role === "Mentor") {
        await page
          .getByRole("button", { name: "Shared library", exact: true })
          .click();
        await page
          .getByRole("heading", { name: "Shared library", exact: true })
          .waitFor();
        assert.equal(
          await page
            .getByRole("button", { name: "Upload file", exact: true })
            .count(),
          0,
        );
        assert.equal(
          await page
            .getByRole("button", { name: "New folder", exact: true })
            .count(),
          0,
        );
      }
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `Overflow: ${role} ${width}`,
      );
      await page.waitForTimeout(5200);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: path.join(output, `${role}-${width}.png`),
        fullPage: true,
      });
      fail = true;
      await page.reload();
      await page
        .getByRole("heading", { name: "We could not load this content" })
        .waitFor();
      fail = false;
      await page
        .getByRole("button", { name: "Try again", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Grade 4", exact: true })
        .waitFor();
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        `PASS ${role} ${width}: folder CRUD, upload, scope controls, error/retry, no horizontal overflow`,
      );
    }
  }
  // Exercise the real class Materials component through its workspace route.
  // Search must reach the API; filtering the first client page would miss Needle.
  const context = await browser.newContext({
    locale: "en-GB",
    viewport: { width: 1440, height: 950 },
  });
  await context.addInitScript(() =>
    localStorage.setItem("helix.ui.language.v1", "en"),
  );
  const page = await context.newPage();
  const errors = [];
  const materialRequests = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/hubs/**", (route) => route.abort());
  // The class workspace uses ten rows per page: the eleventh checks page two.
  const files = Array.from({ length: 11 }, (_, index) => ({
    id: index + 1,
    title: index === 10 ? "Needle worksheet" : `Worksheet ${index + 1}`,
    classId: 10,
    fileType: "Pdf",
    skillAreaId: 1,
    skillAreaName: "Reading",
    level: "All",
    uploadedBy: 7,
    createdAt: "2026-10-01T00:00:00Z",
  }));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const json = (data) => route.fulfill({ json: data });
    if (url.pathname === "/api/auth/refresh")
      return json({
        isAuthenticated: true,
        accessToken: "mock",
        user: {
          id: 7,
          role: "Mentor",
          fullName: "Library reviewer",
          status: "Active",
          email: "review@example.invalid",
        },
      });
    if (url.pathname === "/api/classes")
      return json(
        paged([
          {
            id: 10,
            name: "Grade 4",
            mentorId: 7,
            courseName: "English",
            status: "Active",
          },
        ]),
      );
    if (url.pathname === "/api/classes/10")
      return json({
        id: 10,
        name: "Grade 4",
        mentorId: 7,
        courseId: 1,
        courseName: "English",
        status: "Active",
        capacity: 15,
        activeEnrollmentsCount: 0,
      });
    if (url.pathname === "/api/skillareas")
      return json([
        { id: 1, name: "Reading" },
        { id: 2, name: "Listening" },
      ]);
    if (url.pathname === "/api/materials") {
      const params = Object.fromEntries(url.searchParams);
      materialRequests.push(params);
      const pageNumber = Number(params.pageNumber || 1);
      const pageSize = Number(params.pageSize || 20);
      const filtered = files.filter(
        (file) =>
          (!params.search ||
            file.title.toLowerCase().includes(params.search.toLowerCase())) &&
          (!params.skillAreaId ||
            file.skillAreaId === Number(params.skillAreaId)),
      );
      return json({
        ...paged(
          filtered.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
          pageNumber,
          filtered.length,
        ),
        pageSize,
        totalPages: Math.ceil(filtered.length / pageSize),
      });
    }
    return json(paged([]));
  });
  await page.goto(`${origin}/mentor/classes/10?view=materials`);
  await page.getByText("Worksheet 1", { exact: true }).waitFor();
  await page
    .getByRole("navigation", { name: "Pagination", exact: true })
    .getByRole("button", { name: "Next page", exact: true })
    .click();
  await page.getByText("Needle worksheet", { exact: true }).waitFor();
  const search = page.getByPlaceholder(/Search materials by title/);
  const searched = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === "/api/materials" &&
      url.searchParams.get("search") === "Needle" &&
      url.searchParams.get("pageNumber") === "1"
    );
  });
  await search.fill("Needle");
  await searched;
  await page.getByText("Needle worksheet", { exact: true }).waitFor();
  assert.ok(
    materialRequests.some(
      (params) => params.search === "Needle" && params.pageNumber === "1",
    ),
  );
  assert.deepEqual(errors, []);
  await page.goto(`${origin}/mentor/classes/10?view=invalid&tab=invalid`);
  await page.getByRole("heading", { name: "No session slots scheduled yet for Grade 4", exact: true }).waitFor();
  assert.deepEqual(errors, []);
  await context.close();
  console.log(
    "PASS class materials: server search, pagination reset, invalid workspace URL fallback",
  );
} finally {
  await browser.close();
}
