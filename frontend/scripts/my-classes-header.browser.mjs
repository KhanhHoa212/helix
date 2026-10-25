// Real React screen with synthetic HTTP responses; no database writes.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { installWorkspaceFixtures } from "./teaching-workspace.browser.mjs";

const origin = process.env.HELIX_WORKSPACE_ORIGIN || "http://127.0.0.1:5173";
const output = join(tmpdir(), "helix-my-classes-header");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });

try {
  for (const width of [375, 768, 1024, 1280, 1920]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    const fixture = {};
    await installWorkspaceFixtures(context, fixture);
    const state = { mode: "normal", requests: [] };
    await context.route("**/api/classes**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== "/api/classes") return route.fallback();
      assert.equal(route.request().method(), "GET");
      state.requests.push(Object.fromEntries(url.searchParams));
      if (state.mode === "loading") await state.resume;
      if (state.mode === "error")
        return route.fulfill({
          status: 500,
          json: { message: "Class directory could not be loaded." },
        });
      const rows = Array.from({ length: 3 }, (_, index) => ({
        id: 13 + index,
        name: ["Communication B2", "Grammar B1", "Conversation A2"][index],
        courseName: "English Communication",
        status: index === 1 ? "InProgress" : "Upcoming",
        capacity: 15,
        mentorId: 2,
        activeEnrollmentsCount: index === 0 ? 10 : 0,
        upcomingSessionsCount: index === 0 ? 20 : 0,
        sessionsCount: 10,
      }));
      const search = url.searchParams.get("search")?.toLowerCase();
      const status = url.searchParams.get("status");
      const items =
        state.mode === "empty"
          ? []
          : rows.filter(
              (row) =>
                (!search || row.name.toLowerCase().includes(search)) &&
                (!status || row.status === status),
            );
      if (state.mode === "large" && items[0]) {
        items[0].activeEnrollmentsCount = 1284500;
        items[0].capacity = 1284500;
        items[0].upcomingSessionsCount = 0;
      }
      return route.fulfill({
        json: {
          items,
          totalCount: items.length,
          totalPages: 1,
          pageNumber: 1,
          pageSize: 10,
        },
      });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const open = async () => {
      await page.goto(`${origin}/mentor/classes`);
      await page
        .getByRole("heading", { name: "My Classes", exact: true })
        .waitFor();
    };
    const header = page.locator('header[aria-labelledby="my-classes-heading"]');
    const assertMetrics = async (students, upcoming) => {
      await page.waitForFunction(
        ([first, second]) => {
          const values = document.querySelectorAll(
            'header[aria-labelledby="my-classes-heading"] dd',
          );
          return (
            values[0]?.textContent === first &&
            values[1]?.textContent === second
          );
        },
        [students, upcoming],
      );
    };
    const assertLayout = async (compact = true) => {
      const result = await header.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return {
          height: box.height,
          clipped: [...element.querySelectorAll("span,p,h1,dt,dd")].some(
            (child) => child.scrollWidth > child.clientWidth + 1,
          ),
          overflow:
            document.documentElement.scrollWidth > window.innerWidth + 1,
          metricAlignment: ["dt", "dd"].every((tag) => {
            const cells = [...element.querySelectorAll(tag)].map((node) =>
              node.getBoundingClientRect(),
            );
            return (
              cells.length === 2 && Math.abs(cells[0].top - cells[1].top) < 1
            );
          }),
          equalMetricColumns: (() => {
            const cells = [...element.querySelectorAll("dl > div")].map(
              (node) => node.getBoundingClientRect(),
            );
            return (
              cells.length === 2 &&
              Math.abs(cells[0].width - cells[1].width) < 1
            );
          })(),
        };
      });
      assert.equal(
        result.metricAlignment,
        true,
        `${width}: misaligned metrics`,
      );
      assert.equal(
        result.equalMetricColumns,
        true,
        `${width}: uneven metric columns`,
      );
      assert.equal(result.clipped, false, `${width}: clipped header text`);
      assert.equal(
        result.overflow,
        false,
        `${width}: horizontal page overflow`,
      );
      if (compact && width >= 1024)
        assert.ok(result.height <= 112, `${width}: header too tall`);
      assert.equal(await page.locator("h1").count(), 1);
    };

    await open();
    await assertMetrics("10", "20");
    await assertLayout();
    await page.screenshot({ path: join(output, `classes-${width}.png`) });
    await page.getByPlaceholder("Search by class or course…").fill("Grammar");
    await assertMetrics("0", "0");
    assert.ok(state.requests.some((request) => request.search === "Grammar"));
    assert.ok((await header.innerText()).includes("Matching"));
    await page
      .getByRole("button", { name: "Clear search", exact: true })
      .click();
    await assertMetrics("10", "20");
    await page
      .getByRole("button", { name: "In Progress", exact: true })
      .click();
    await assertMetrics("0", "0");
    assert.ok(
      state.requests.some((request) => request.status === "InProgress"),
    );
    await page
      .getByRole("button", { name: "All Classes", exact: true })
      .click();
    await assertMetrics("10", "20");
    await page.getByRole("button", { name: "Table View", exact: true }).click();
    await page
      .getByRole("button", { name: "Workspace", exact: true })
      .first()
      .waitFor();
    await assertMetrics("10", "20");
    await page.getByRole("button", { name: "Grid View", exact: true }).click();
    await page
      .getByRole("button", { name: "Open Workspace", exact: true })
      .first()
      .click();
    await page.waitForURL(/\/mentor\/classes\/13(?:\?|$)/);

    state.mode = "large";
    await open();
    await assertMetrics("1,284,500", "0");
    await assertLayout();
    await header
      .locator("span")
      .first()
      .evaluate((node) => {
        node.textContent = "1,284,500";
      });
    await assertLayout(false);
    await header.locator("h1").evaluate((node) => {
      node.textContent = "Teaching classes and learning workspaces ".repeat(5);
    });
    await assertLayout(false);
    state.mode = "empty";
    await open();
    await assertMetrics("0", "0");
    await page.getByRole("heading", { name: "No classes found" }).waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Next", exact: true }).count(),
      0,
    );
    state.mode = "loading";
    let resume;
    state.resume = new Promise((resolve) => {
      resume = resolve;
    });
    await open();
    await assertMetrics("—", "—");
    assert.equal(await header.getAttribute("aria-busy"), "true");
    state.mode = "error";
    resume();
    await page.getByRole("button", { name: /retry|try again/i }).waitFor();
    await assertMetrics("—", "—");
    state.mode = "normal";
    await page.getByRole("button", { name: /retry|try again/i }).click();
    await assertMetrics("10", "20");
    assert.deepEqual(errors, []);
    assert.deepEqual(fixture.writes, []);
    assert.deepEqual(fixture.unexpected, []);
    await context.close();
    console.log(`PASS My Classes header and existing controls at ${width}px`);
  }
} finally {
  await browser.close();
}
console.log(`Screenshots: ${output}`);
