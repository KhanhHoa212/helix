// Opt-in acceptance. All /api calls (including login/refresh) reach real controllers/DB/R2.
// Start backend/tools/Helix.ClassAcceptance --serve first. No request interception.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const api = "http://127.0.0.1:4252";
const origin = "http://127.0.0.1:4221";
const fixtureResponse = await fetch(`${api}/acceptance/fixture`);
assert.ok(fixtureResponse.ok, "Start isolated ClassAcceptance --serve first");
const fixture = await fixtureResponse.json();
const output = join(tmpdir(), "helix-class-live-20261014");
const checks = [],
  errors = [];
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4221",
    "--strictPort",
  ],
  {
    cwd: new URL("..", import.meta.url),
    stdio: "ignore",
    env: { ...process.env, VITE_API_URL: api, VITE_GOOGLE_CLIENT_ID: "" },
  },
);
let browser;
const contexts = [];
async function login(role) {
  const context = await browser.newContext();
  contexts.push(context);
  const response = await context.request.post(`${origin}/api/auth/login`, {
    data: { email: fixture.actors[role].email, password: fixture.password },
  });
  assert.equal(response.status(), 200, `${role} real login`);
  const identity = await response.json();
  return {
    context,
    headers: { Authorization: `Bearer ${identity.accessToken}` },
  };
}
async function read(actor, path, expected = 200) {
  const response = await actor.context.request.get(origin + path, {
    headers: actor.headers,
  });
  assert.equal(response.status(), expected, `${path}: expected ${expected}`);
  return expected === 200 ? response.json() : null;
}
function passed(label) {
  checks.push(label);
  console.log("PASS " + label);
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
  const anonymous = await browser.newContext();
  contexts.push(anonymous);
  assert.equal(
    (await anonymous.request.get(`${origin}/api/classes`)).status(),
    401,
  );
  const admin = await login("Admin"),
    coordinator = await login("Coordinator"),
    mentor = await login("Mentor"),
    outsider = await login("Other Mentor"),
    substitute = await login("Substitute"),
    student = await login("Student"),
    representative = await login("Representative");
  assert.equal((await read(admin, "/api/classes?pageSize=100")).totalCount, 23);
  assert.equal(
    (await read(coordinator, "/api/classes?pageSize=100")).totalCount,
    23,
  );
  const mentorClasses = await read(mentor, "/api/classes?pageSize=20");
  assert.equal(mentorClasses.totalCount, 21);
  assert.equal(mentorClasses.items.length, 20);
  assert.equal(
    (await read(mentor, "/api/classes?pageNumber=2&pageSize=20")).items.length,
    1,
  );
  assert.equal(
    (
      await read(
        mentor,
        `/api/classes?mentorId=${fixture.actors["Other Mentor"].id}`,
      )
    ).totalCount,
    0,
  );
  await read(mentor, `/api/classes/${fixture.foreignClassId}`, 404);
  await read(outsider, `/api/classes/${fixture.mainClassId}`, 404);
  assert.equal((await read(substitute, "/api/classes")).totalCount, 1);
  const replacement = await read(
    substitute,
    `/api/classes/${fixture.substituteClassId}`,
  );
  assert.equal(replacement.upcomingSessions.length, 1);
  assert.equal(replacement.upcomingSessions[0].notes, "Substitute notes");
  assert.equal(replacement.canReassignMentor, false);
  assert.equal((await read(student, "/api/classes")).totalCount, 1);
  const own = await read(student, `/api/classes/${fixture.mainClassId}`);
  assert.ok(
    own.upcomingSessions.every(
      (s) =>
        s.notes === null && s.recordingLink === null && s.meetingLink === null,
    ),
  );
  await read(student, `/api/classes/${fixture.foreignClassId}`, 404);
  await read(representative, "/api/classes", 403);
  await read(representative, `/api/classes/${fixture.mainClassId}`, 403);
  passed(
    "Real login/JWT/PostgreSQL: all five roles, substitute Mentor, scoped count/pagination and negative ID/filter authorization",
  );
  const page = await mentor.context.newPage();
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${origin}/mentor/classes`);
  await page
    .getByRole("heading", { name: "My Classes", exact: true })
    .waitFor();
  passed("Real refresh cookie restores browser identity without mocked auth");
  for (const [role, routes] of [
    [coordinator, ["", "/setup", "/sessions", "/students"]],
    [
      mentor,
      [
        "?view=materials",
        `?view=assignments&session=${fixture.lastSessionId}`,
        `/sessions/${fixture.firstSessionId}?tab=overview`,
        `/sessions/${fixture.firstSessionId}?tab=materials`,
        `/sessions/${fixture.firstSessionId}?tab=exercises`,
        `/sessions/${fixture.firstSessionId}?tab=students`,
      ],
    ],
  ]) {
    const p = await role.context.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    for (const suffix of routes) {
      const path = `${role === coordinator ? "coordinator" : "mentor"}/classes/${fixture.mainClassId}${suffix}`;
      console.log("Checking real route " + path);
      await p.goto(`${origin}/${path}`);
      try {
        await p
          .getByText("Class Verify Main", { exact: true })
          .first()
          .waitFor();
      } catch (error) {
        await p.screenshot({
          path: join(output, "failed-route.png"),
          fullPage: true,
        });
        console.log((await p.locator("body").innerText()).slice(0, 2500));
        throw error;
      }
      for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
        await p.setViewportSize({ width, height: 1000 });
        await p.waitForTimeout(150);
        const collapse = p.getByRole("button", {
          name: "Collapse slots",
          exact: true,
        });
        if (width < 1024 && (await collapse.isVisible()))
          await collapse.click();
        assert.equal(
          await p.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          `${path} ${width}`,
        );
        if (width === 375)
          await p.screenshot({
            path: join(output, path.replaceAll(/[/?=&]/g, "_") + ".png"),
          });
      }
      if (suffix.includes("view=assignments")) {
        await p
          .getByLabel("Filter by session")
          .locator('option[value="' + fixture.lastSessionId + '"]')
          .waitFor({ state: "attached", timeout: 60000 });
        assert.equal(
          new URL(p.url()).searchParams.get("session"),
          String(fixture.lastSessionId),
        );
        assert.equal(
          await p.getByLabel("Filter by session").inputValue(),
          String(fixture.lastSessionId),
        );
        await p
          .getByRole("button", { name: "Next session options", exact: true })
          .click();
        assert.equal(
          await p.getByLabel("Filter by session").inputValue(),
          String(fixture.lastSessionId),
        );
      }
    }
    await p.close();
  }
  passed(
    "10 Class/session route-tab cases × six widths against real API/DB; session #105 retained beyond first 100",
  );
  // Browser upload calls the real Materials API and real cloud storage.
  await read(mentor, "/api/materials?classId=" + fixture.mainClassId);
  await page.setViewportSize({ width: 375, height: 1000 });
  await page.goto(
    `${origin}/mentor/classes/${fixture.mainClassId}?view=materials`,
  );
  await page
    .getByRole("button", { name: /Upload Material/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Upload Class Material",
    exact: true,
  });
  await dialog
    .getByLabel("Material Title", { exact: false })
    .fill("Acceptance R2 material");
  const bytes = Buffer.from(
    "%PDF-1.4\n% HELIX disposable acceptance file\n%%EOF\n",
  );
  await dialog.getByLabel("File Binary", { exact: false }).setInputFiles({
    name: "class-acceptance.pdf",
    mimeType: "application/pdf",
    buffer: bytes,
  });
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("Tab");
    assert.ok(await dialog.evaluate((n) => n.contains(document.activeElement)));
  }
  await dialog
    .getByLabel("Skill Area", { exact: true })
    .selectOption({ label: "Reading" });
  const uploaded = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/materials" &&
      r.request().method() === "POST",
    { timeout: 180000 },
  );
  await dialog
    .getByRole("button", { name: "Upload Material", exact: true })
    .click();
  let response;
  try {
    response = await uploaded;
  } catch (error) {
    await page.screenshot({
      path: join(output, "upload-failed.png"),
      fullPage: true,
    });
    console.log((await page.locator("body").innerText()).slice(-2000));
    throw error;
  }
  assert.equal(response.status(), 200, "Real cloud upload");
  const material = await response.json();
  const persistedMaterials = await read(
    mentor,
    "/api/materials?classId=" + fixture.mainClassId,
  );
  assert.ok(persistedMaterials.items.some((m) => m.id === material.id));
  await page.reload();
  await page
    .getByText("Acceptance R2 material", { exact: true })
    .first()
    .waitFor();
  const access = await read(mentor, `/api/materials/${material.id}/access-url`);
  const downloaded = await fetch(access.url);
  assert.equal(downloaded.status, 200);
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), bytes);
  const corsCheck = await fetch(access.url, { headers: { Origin: origin } });
  console.log(
    "R2 allowed-origin header for isolated browser: " +
      (corsCheck.headers.get("access-control-allow-origin") || "absent"),
  );
  const attachment = await read(
    mentor,
    `/api/materials/${material.id}/access-url?download=true`,
  );
  const attachmentResponse = await fetch(attachment.url);
  assert.ok(attachmentResponse.ok);
  assert.match(
    attachmentResponse.headers.get("content-disposition") || "",
    /^attachment;/,
  );
  await read(
    outsider,
    `/api/materials/${material.id}/access-url?download=true`,
    403,
  );
  await read(outsider, `/api/materials/${material.id}/access-url`, 403);
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const browserDownload = await downloadEvent;
  assert.equal(
    browserDownload.suggestedFilename(),
    "Acceptance R2 material.pdf",
  );
  assert.deepEqual(await readFile(await browserDownload.path()), bytes);
  const popupEvent = page.waitForEvent("popup");
  await page
    .getByRole("button", {
      name: "Preview file Acceptance R2 material",
      exact: true,
    })
    .click();
  const preview = await popupEvent;
  await preview.waitForURL((url) => url.protocol === "https:");
  await preview.close();
  passed(
    "Browser PDF upload → PostgreSQL metadata → reload → signed R2 and actual browser Download byte-identical with .pdf filename; real preview popup and outsider denial",
  );
  await page.goto(
    `${origin}/mentor/classes/${fixture.mainClassId}/sessions/${fixture.firstSessionId}?tab=materials`,
  );
  const collapse = page.getByRole("button", {
    name: "Collapse slots",
    exact: true,
  });
  if (await collapse.isVisible()) await collapse.click();
  await page
    .getByRole("button", { name: "Attach material", exact: true })
    .first()
    .click();
  const picker = page.getByRole("dialog", {
    name: "Attach Class Material",
    exact: true,
  });
  await picker
    .locator("div.group")
    .filter({ hasText: "Acceptance R2 material" })
    .getByRole("button", { name: "Attach", exact: true })
    .click();
  await page
    .getByText("Material attached to session.", { exact: true })
    .waitFor();
  await page.reload();
  if (await collapse.isVisible()) await collapse.click();
  await page
    .getByText("Acceptance R2 material", { exact: true })
    .first()
    .waitFor();
  const attached = await read(
    mentor,
    `/api/sessions/${fixture.firstSessionId}/materials`,
  );
  assert.ok(attached.some((m) => m.material.id === material.id));
  const sessionDownloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const sessionDownload = await sessionDownloadEvent;
  assert.deepEqual(await readFile(await sessionDownload.path()), bytes);
  await page.getByRole("button", { name: /^Remove .* from session$/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await page
    .getByText("Material removed from session.", { exact: true })
    .waitFor();
  await page.reload();
  assert.equal(
    (await read(mentor, `/api/sessions/${fixture.firstSessionId}/materials`))
      .length,
    0,
  );
  assert.equal(
    (
      await read(mentor, `/api/materials/${material.id}/access-url`)
    ).url.startsWith("https:"),
    true,
  );
  passed(
    "Session material attach persists; browser Download byte-identical; Remove persists and original material remains accessible",
  );
  await page.goto(`${origin}/mentor/materials`);
  await page.getByRole("button", { name: "New folder", exact: true }).click();
  let folderDialog = page.getByRole("dialog", {
    name: "New folder",
    exact: true,
  });
  await folderDialog.locator("input").fill("Live acceptance folder");
  let savedFolder = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/materiallibrary/folders" &&
      r.request().method() === "POST",
  );
  await folderDialog
    .getByRole("button", { name: "Save folder", exact: true })
    .click();
  assert.ok((await savedFolder).ok());
  await page
    .getByRole("button", { name: "Rename Live acceptance folder", exact: true })
    .click();
  folderDialog = page.getByRole("dialog", {
    name: "Rename folder",
    exact: true,
  });
  await folderDialog.locator("input").fill("Renamed acceptance folder");
  savedFolder = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/materiallibrary/folders" &&
      r.request().method() === "POST",
  );
  await folderDialog
    .getByRole("button", { name: "Save folder", exact: true })
    .click();
  assert.ok((await savedFolder).ok());
  await page.reload();
  await page
    .getByRole("button", { name: "Renamed acceptance folder", exact: true })
    .click();
  await page.getByRole("button", { name: "Upload file", exact: true }).click();
  const libraryUpload = page.getByRole("dialog", {
    name: "Upload file",
    exact: true,
  });
  await libraryUpload.locator('input[type="file"]').setInputFiles({
    name: "library-acceptance.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.concat([bytes, Buffer.from("% personal library\n")]),
  });
  await libraryUpload
    .getByLabel("File name", { exact: false })
    .fill("Personal library PDF");
  await libraryUpload
    .getByLabel("Skill area", { exact: false })
    .selectOption({ label: "Reading" });
  const libraryUploaded = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/materials" &&
      r.request().method() === "POST",
    { timeout: 180000 },
  );
  await libraryUpload
    .getByRole("button", { name: "Upload file", exact: true })
    .click();
  const libraryResponse = await libraryUploaded;
  assert.ok(libraryResponse.ok());
  const libraryFile = await libraryResponse.json();
  await libraryUpload.waitFor({ state: "detached" });
  await page
    .getByRole("button", { name: "Personal library PDF", exact: true })
    .waitFor();
  await page.screenshot({
    path: join(output, "personal-library-375.png"),
    fullPage: true,
  });
  const libraryPopupEvent = page.waitForEvent("popup");
  await page
    .getByRole("button", {
      name: "Preview file Personal library PDF",
      exact: true,
    })
    .click();
  const libraryPopup = await libraryPopupEvent;
  await libraryPopup.waitForURL((url) => url.protocol === "https:");
  await libraryPopup.close();
  await page
    .getByRole("button", {
      name: "Delete file Personal library PDF",
      exact: true,
    })
    .click();
  const deletedFile = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === `/api/materials/${libraryFile.id}` &&
      r.request().method() === "DELETE",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  assert.ok((await deletedFile).ok());
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Delete folder Renamed acceptance folder",
      exact: true,
    })
    .click();
  const deletedFolder = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname.startsWith("/api/materiallibrary/folders/") &&
      r.request().method() === "DELETE",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  assert.ok((await deletedFolder).ok());
  await page.reload();
  assert.equal(
    await page.getByText("Renamed acceptance folder", { exact: true }).count(),
    0,
  );
  passed(
    "Personal library: real folder create/rename/reload, PDF upload/preview/delete, and empty-folder deletion persist",
  );
  const before = await read(
    coordinator,
    `/api/sessions/${fixture.firstSessionId}`,
  );
  const schedule = {
    mentorId: before.mentorId,
    sessionDate: before.sessionDate,
    startTime: "16:00:00",
    endTime: "16:30:00",
    meetingLink: before.meetingLink,
    expectedUpdatedAt: before.updatedAt,
  };
  const saved = await coordinator.context.request.put(
    `${origin}/api/sessions/${before.id}/schedule`,
    { headers: coordinator.headers, data: schedule },
  );
  assert.equal(saved.status(), 200);
  assert.equal(
    (await read(coordinator, `/api/sessions/${before.id}`)).startTime,
    "16:00:00",
  );
  assert.equal(
    (
      await coordinator.context.request.put(
        `${origin}/api/sessions/${before.id}/schedule`,
        { headers: coordinator.headers, data: schedule },
      )
    ).status(),
    409,
  );
  passed(
    "Real session schedule UPDATE persists and rejects stale UpdatedAt with 409",
  );
  assert.deepEqual(errors, []);
  await writeFile(
    join(output, "results.json"),
    JSON.stringify({ checks, errors, mockedRequests: 0 }, null, 2),
  );
  console.log("PASS class live acceptance; output " + output);
} finally {
  await browser?.close();
  server.kill();
  // The host verifies/removes only keys recorded in its isolated DB, then drops that DB.
  await fetch(`${api}/acceptance/finish`, {
    method: "POST",
    headers: { "X-Acceptance-Key": fixture.finishKey },
  });
}
