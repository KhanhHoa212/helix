// Real routed UI with deterministic HTTP failures. Live server checks are separate.
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { installWorkspaceFixtures } from "./teaching-workspace.browser.mjs";
const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
const out = "artifacts/material-library-review";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const labels = JSON.parse(
  await readFile("src/shared/i18n/locales/en.json", "utf8"),
).materials;
const paged = (items, page = 1, total = items.length) => ({
  items,
  pageNumber: page,
  pageSize: 20,
  totalCount: total,
  totalPages: Math.ceil(total / 20),
});
const checks = [];
try {
  for (const width of [375, 768, 1440, 1920]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      reducedMotion: "reduce",
    });
    await context.addInitScript(() =>
      localStorage.setItem("helix.ui.language.v1", "en"),
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let version = 0,
      conflict = false,
      deleteFails = false;
    const writes = [],
      queries = [];
    const file = {
      id: 101,
      title: "Lesson audio.wav",
      description: "Listening practice",
      fileType: "Audio",
      skillAreaId: 1,
      skillAreaName: "Listening",
      level: "Beginner",
      createdAt: "2026-11-16T01:00:00Z",
      updatedAt: "2026-11-16T01:00:00Z",
      uploadedBy: 7,
      isArchived: false,
    };
    const files = [file];
    await page.route("**/hubs/**", (route) => route.abort());
    await page.route("**/api/**", async (route) => {
      const r = route.request(),
        u = new URL(r.url()),
        method = r.method();
      if (!u.pathname.startsWith("/api/")) return route.continue();
      const json = (data) => route.fulfill({ json: data });
      if (u.pathname === "/api/auth/refresh")
        return json({
          isAuthenticated: true,
          accessToken: "fixture",
          user: {
            id: 7,
            role: "Mentor",
            fullName: "Library reviewer",
            email: "review@example.invalid",
            status: "Active",
          },
        });
      if (u.pathname === "/api/skillareas")
        return json([
          { id: 1, name: "Listening" },
          { id: 2, name: "Reading" },
        ]);
      if (u.pathname === "/api/materiallibrary") {
        queries.push(Object.fromEntries(u.searchParams));
        const pageNum = Number(u.searchParams.get("filePage")) || 1;
        const archived = u.searchParams.get("archived") === "true";
        const level = u.searchParams.get("level"),
          format = u.searchParams.get("fileType"),
          search = u.searchParams.get("search")?.toLowerCase();
        const filtered = files.filter(
          (f) =>
            f.isArchived === archived &&
            (!level || f.level === level) &&
            (!format || f.fileType === format) &&
            (!search ||
              f.title.toLowerCase().includes(search) ||
              f.description.toLowerCase().includes(search)),
        );
        return json({
          breadcrumbs: [],
          folders: paged([]),
          files: paged(
            filtered.slice((pageNum - 1) * 20, pageNum * 20),
            pageNum,
            filtered.length,
          ),
        });
      }
      if (u.pathname === "/api/materials/101" && method === "PUT") {
        writes.push(r.postData());
        if (conflict)
          return route.fulfill({
            status: 409,
            json: { message: "The material changed. Refresh and try again." },
          });
        const body = r.postData();
        const field = (name) =>
          body.match(new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`))?.[1];
        file.title = field("Title");
        file.description = field("Description");
        file.level = field("Level");
        file.skillAreaId = Number(field("SkillAreaId"));
        file.updatedAt = `2026-11-16T01:00:${String(++version).padStart(2, "0")}Z`;
        return route.fulfill({ status: 204 });
      }
      if (u.pathname === "/api/materials/101/archive") {
        writes.push(r.postDataJSON());
        file.isArchived = r.postDataJSON().archived;
        file.updatedAt = `2026-11-16T01:00:${String(++version).padStart(2, "0")}Z`;
        return route.fulfill({ status: 204 });
      }
      if (u.pathname.match(/^\/api\/materials\/\d+$/) && method === "DELETE") {
        if (deleteFails)
          return route.fulfill({
            status: 409,
            json: { message: "This file is used by a class or session." },
          });
        files.splice(
          files.findIndex((f) => f.id === Number(u.pathname.split("/").at(-1))),
          1,
        );
        return route.fulfill({ status: 204 });
      }
      if (u.pathname === "/api/materials/101/access-url")
        return json({ url: "https://library.example.test/audio.wav" });
      return json([]);
    });
    const audio = Buffer.alloc(16044);
    audio.write("RIFF");
    audio.writeUInt32LE(16036, 4);
    audio.write("WAVEfmt ", 8);
    audio.writeUInt32LE(16, 16);
    audio.writeUInt16LE(1, 20);
    audio.writeUInt16LE(1, 22);
    audio.writeUInt32LE(8000, 24);
    audio.writeUInt32LE(16000, 28);
    audio.writeUInt16LE(2, 32);
    audio.writeUInt16LE(16, 34);
    audio.write("data", 36);
    audio.writeUInt32LE(16000, 40);
    await page.route("https://library.example.test/audio.wav", (r) =>
      r.fulfill({ contentType: "audio/wav", body: audio }),
    );
    const select = async (label, option, root = page) => {
      await root.getByRole("combobox", { name: label, exact: true }).click();
      await page.getByRole("option", { name: option, exact: true }).click();
    };
    const action = async (label) => {
      await page
        .getByRole("button", { name: `Actions for ${file.title}`, exact: true })
        .click();
      await page.getByRole("menuitem", { name: label, exact: true }).click();
    };
    await page.goto(origin + "/mentor/materials");
    await page
      .getByText(file.title, { exact: true })
      .waitFor({ timeout: 8000 })
      .catch(async (error) => {
        await page.screenshot({ path: `${out}/failure.png` });
        await writeFile(
          `${out}/failure.txt`,
          (await page.locator("body").innerText()) +
            "\n" +
            JSON.stringify({ errors, queries }),
        );
        throw error;
      });
    const format = page.getByRole("combobox", {
      name: labels.format,
      exact: true,
    });
    await format.click();
    await page.waitForFunction(() => {
      const trigger = document
        .querySelector('[role="combobox"][aria-expanded="true"]')
        ?.getBoundingClientRect();
      const menu = document
        .querySelector("[data-select-popup]")
        ?.getBoundingClientRect();
      return (
        trigger &&
        menu &&
        Math.abs(trigger.x - menu.x) < 3 &&
        Math.abs(trigger.width - menu.width) < 3
      );
    });
    const trigger = await format.boundingBox(),
      menu = await page.locator("[data-select-popup]").boundingBox();
    assert.ok(
      Math.abs(trigger.x - menu.x) < 3,
      "menu is aligned despite CSS zoom",
    );
    assert.ok(
      Math.abs(trigger.width - menu.width) < 3,
      "menu matches trigger width",
    );
    await format.press("Escape");
    await select(labels.level, labels.levelBeginner);
    await select(labels.format, labels.audio);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("search=practice")),
      page.getByRole("searchbox").fill("practice"),
    ]);
    assert.equal(queries.at(-1).fileType, "Audio");
    assert.equal(queries.at(-1).level, "Beginner");
    await page
      .getByRole("button", { name: labels.clearFilters, exact: true })
      .click();
    await page.getByText(file.title, { exact: true }).waitFor();
    await page.getByRole("button", { name: "Load audio", exact: true }).click();
    let dialog = page.getByRole("dialog");
    await dialog
      .getByRole("button", { name: "Load audio", exact: true })
      .click();
    await page.waitForFunction(
      () => document.querySelector("audio")?.readyState >= 1,
    );
    await page.locator("audio").evaluate((a) => a.play());
    await page.waitForFunction(
      () => document.querySelector("audio")?.currentTime > 0,
    );
    await dialog
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    await action(labels.editMaterial);
    dialog = page.getByRole("dialog", {
      name: labels.editMaterial,
      exact: true,
    });
    await dialog
      .getByRole("textbox", { name: labels.materialTitle, exact: false })
      .fill("Edited lesson audio.wav");
    await dialog
      .getByRole("combobox", { name: labels.level, exact: true })
      .click();
    await page
      .getByRole("option", { name: labels.levelElementary, exact: true })
      .press("Escape");
    assert.equal(
      await dialog.isVisible(),
      true,
      "Escape closes select without closing editor",
    );
    await select(labels.level, labels.levelElementary, dialog);
    await dialog
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByText(file.title, { exact: true }).waitFor();
    assert.equal(file.level, "Elementary");
    assert.ok(writes[0].includes("ExpectedUpdatedAt"));
    await action(labels.editMaterial);
    dialog = page.getByRole("dialog", {
      name: labels.editMaterial,
      exact: true,
    });
    await dialog
      .getByRole("textbox", { name: labels.materialTitle, exact: false })
      .fill("Unsaved conflict title");
    conflict = true;
    await dialog
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await dialog.getByRole("alert").waitFor();
    assert.equal(
      await dialog
        .getByRole("textbox", { name: labels.materialTitle, exact: false })
        .inputValue(),
      "Unsaved conflict title",
    );
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: labels.discard, exact: true })
      .click();
    conflict = false;
    await action(labels.archive);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: labels.archive, exact: true })
      .click();
    await page
      .getByRole("heading", { name: labels.empty, exact: true })
      .waitFor();
    await select(labels.status, labels.archived);
    await page.getByText(file.title, { exact: true }).waitFor();
    await action(labels.restore);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: labels.restore, exact: true })
      .click();
    await page
      .getByRole("heading", { name: labels.noMatches, exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: labels.clearFilters, exact: true })
      .click();
    await page.getByText(file.title, { exact: true }).waitFor();
    deleteFails = true;
    await action("Delete");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await page.getByRole("dialog").getByRole("alert").waitFor();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    deleteFails = false;
    files.push(
      ...Array.from({ length: 20 }, (_, i) => ({
        ...file,
        id: 200 + i,
        title: `Z file ${String(i).padStart(2, "0")}`,
      })),
    );
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page.getByRole("button", { name: "Next page", exact: true }).click();
    await page.getByText("Z file 19", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Actions for Z file 19", exact: true })
      .click();
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await page.getByText(file.title, { exact: true }).waitFor();
    assert.equal(
      queries.at(-1).filePage,
      "1",
      "delete last row returns to valid page",
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      ),
      false,
    );
    assert.deepEqual(errors, []);
    await page.screenshot({
      path: `${out}/library-${width}.png`,
      fullPage: true,
    });
    checks.push(
      `${width}px: menu geometry/keyboard, combined filters, audio playback, edit/version/conflict, archive/restore, linked-file error, final-row pagination and no overflow`,
    );
    console.log("PASS", checks.at(-1));
    await context.close();
  }
  for (const width of [375, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      reducedMotion: "reduce",
    });
    await context.addInitScript(() =>
      localStorage.setItem("helix.ui.language.v1", "en"),
    );
    await installWorkspaceFixtures(context);
    const page = await context.newPage(),
      writes = [],
      attached = [];
    const file = {
      id: 501,
      title: "Library reading worksheet.pdf",
      description: "",
      fileType: "Pdf",
      skillAreaId: 1,
      skillAreaName: "Reading",
      level: "Beginner",
      createdAt: "2026-11-16T01:00:00Z",
      uploadedBy: 2,
    };
    await context.route("**/api/**", async (route) => {
      const r = route.request(),
        u = new URL(r.url()),
        method = r.method();
      if (u.pathname === "/api/materiallibrary")
        return route.fulfill({
          json: { breadcrumbs: [], folders: paged([]), files: paged([file]) },
        });
      if (u.pathname === "/api/materiallibrary/attach") {
        const input = r.postDataJSON();
        writes.push(input);
        attached.push({
          material: file,
          displayOrder: 0,
          isPostSession: false,
          attachedAt: "2026-11-16T01:00:00Z",
        });
        return route.fulfill({ json: { added: 1 } });
      }
      if (u.pathname === "/api/sessions/901/materials" && method === "GET")
        return route.fulfill({ json: attached });
      if (u.pathname === "/api/sessions/901/materials/501/placement") {
        writes.push(r.postDataJSON());
        attached[0].isPostSession = r.postDataJSON().isPostSession;
        return route.fulfill({ status: 204 });
      }
      if (
        u.pathname === "/api/sessions/901/materials/501" &&
        method === "DELETE"
      ) {
        attached.length = 0;
        return route.fulfill({ status: 204 });
      }
      return route.fallback();
    });
    await page.goto(
      origin + "/mentor/classes/13/sessions/901?view=session&tab=materials",
    );
    await page
      .getByRole("button", { name: "From library", exact: true })
      .click();
    let dialog = page.getByRole("dialog");
    await dialog
      .getByRole("button", {
        name: labels.selectFile.replace("{{name}}", file.title),
        exact: true,
      })
      .click();
    await dialog
      .getByRole("button", { name: "Shared library", exact: true })
      .click();
    assert.equal(
      await dialog
        .getByRole("button", { name: labels.addSelected, exact: true })
        .isDisabled(),
      true,
      "changing library clears the selection",
    );
    await dialog
      .getByRole("button", {
        name: labels.selectFile.replace("{{name}}", file.title),
        exact: true,
      })
      .click();
    await dialog.getByRole("button", { name: /Add selected \(1\)/ }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByText(file.title, { exact: true }).waitFor();
    assert.deepEqual(writes[0], {
      classId: 13,
      sessionId: 901,
      shared: true,
      materialIds: [501],
      folderIds: [],
    });
    await page
      .getByRole("button", { name: `Actions for ${file.title}`, exact: true })
      .click();
    await page
      .getByRole("menuitem", { name: labels.movePostSession, exact: true })
      .click();
    await page.getByText(labels.postSession, { exact: true }).waitFor();
    assert.deepEqual(writes[1], {
      isPostSession: true,
      expectedIsPostSession: false,
    });
    await page
      .getByRole("button", { name: `Actions for ${file.title}`, exact: true })
      .click();
    await page
      .getByRole("menuitem", { name: "Remove from session", exact: true })
      .click();
    dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: /Remove/, exact: false }).click();
    await page
      .getByText("No materials attached yet", { exact: true })
      .waitFor();
    assert.equal(attached.length, 0);
    checks.push(
      `${width}px: real library picker, scope resets selection, exact class/session attach contract, pre/post lesson placement and detach`,
    );
    console.log("PASS", checks.at(-1));
    await context.close();
  }
  await writeFile(`${out}/result.json`, JSON.stringify(checks, null, 2));
} finally {
  await browser.close();
}
