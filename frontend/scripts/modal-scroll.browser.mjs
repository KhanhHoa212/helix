// Shared Modal and real timetable form, with isolated data. No live writes.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const origin = process.env.HELIX_WORKSPACE_ORIGIN || "http://127.0.0.1:5173";
const output = join(tmpdir(), "helix-modal-scroll-20261027");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const harnessName = `modal-scroll-harness-${process.pid}.tsx`;
const harnessFile = new URL(`../artifacts/${harnessName}`, import.meta.url);
const waitForPaint = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
const bounds = (locator) =>
  locator.evaluate((node) => {
    const r = node.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });
const wheel = async (page, x, y, delta) => {
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, delta);
  await page.waitForTimeout(150); // Browser wheel events are applied asynchronously.
};
const fixed = async (dialog, original, height) => {
  const current = await bounds(dialog);
  assert.ok(
    Math.abs(current.top - original.top) <= 1,
    "The dialog must not move with the wheel",
  );
  assert.ok(
    current.top >= 0 && current.bottom <= height,
    "The full dialog stays in the viewport",
  );
  assert.equal(
    await dialog.locator("..").evaluate((node) => node.scrollTop),
    0,
  );
};

try {
  for (const [width, height] of process.argv.includes("--stack-only")
    ? []
    : [
        [375, 667],
        [768, 600],
        [844, 390],
        [1280, 480],
        [1440, 900],
        [1920, 1080],
      ]) {
    const context = await browser.newContext({ viewport: { width, height } });
    await installFixtures(context, "Coordinator");
    await context.route("**/api/sessions/options", (route) =>
      route.fulfill({ json: { classes: [], mentors: [] } }),
    );
    await context.route("**/api/timetable/configuration", (route) =>
      route.fulfill({
        json: {
          version: null,
          isDefault: true,
          slots: Array.from({ length: 12 }, (_, i) => ({
            number: i + 1,
            startTime: `${String(7 + i).padStart(2, "0")}:00:00`,
            endTime: `${String(8 + i).padStart(2, "0")}:00:00`,
          })),
        },
      }),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/coordinator/sessions?week=2026-10-19");
    const trigger = page.getByRole("button", {
      name: "Configure slots",
      exact: true,
    });
    await trigger.scrollIntoViewIfNeeded();
    const previous = await page.evaluate(() => ({
      y: scrollY,
      root: document.documentElement.style.overflow,
      body: document.body.style.overflow,
    }));
    await trigger.click();
    const dialog = page.getByRole("dialog", {
      name: "School-wide time slots",
      exact: true,
    });
    await dialog.waitFor();
    await waitForPaint(page);
    const original = await bounds(dialog),
      body = dialog.locator("[data-modal-body]");
    const heading = dialog.getByRole("heading", {
      name: "School-wide time slots",
      exact: true,
    });
    const save = dialog.getByRole("button", {
      name: "Save slots",
      exact: true,
    });
    const originalHeading = await bounds(heading),
      originalSave = await bounds(save);
    const viewport = await bounds(body);
    await wheel(
      page,
      (viewport.left + viewport.right) / 2,
      (viewport.top + viewport.bottom) / 2,
      1800,
    );
    assert.ok(
      (await body.evaluate((node) => node.scrollTop)) > 0,
      "Only the body must actually scroll",
    );
    await fixed(dialog, original, height);
    assert.deepEqual(
      await bounds(heading),
      originalHeading,
      "Header remains fixed",
    );
    assert.deepEqual(await bounds(save), originalSave, "Footer remains fixed");
    for (const delta of [2200, 2200, -5000]) {
      await wheel(page, 4, height / 2, delta);
      await fixed(dialog, original, height);
    }
    await body.evaluate((node) => {
      node.scrollTop = node.scrollHeight;
    });
    await wheel(
      page,
      (viewport.left + viewport.right) / 2,
      (viewport.top + viewport.bottom) / 2,
      5000,
    );
    await fixed(dialog, original, height);
    assert.equal(
      await page.evaluate(() => scrollY),
      previous.y,
      "The background page is locked",
    );
    assert.equal(
      await dialog.evaluate((node) => node.scrollWidth > node.clientWidth),
      false,
    );
    const unobscured = await save.evaluate((node) => {
      const r = node.getBoundingClientRect();
      return node.contains(
        document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2),
      );
    });
    assert.equal(
      unobscured,
      true,
      "Save stays visible and clickable above scrolled content",
    );
    await dialog.locator('input[type="time"]').first().focus();
    await waitForPaint(page);
    await fixed(dialog, original, height);
    assert.deepEqual(
      await bounds(heading),
      originalHeading,
      "Focusing an offscreen input only scrolls the body",
    );
    await body.evaluate((node) => {
      node.scrollTop = node.scrollHeight;
    });
    await page.screenshot({
      path: join(output, `slots-${width}x${height}.png`),
    });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(
      await page.evaluate(() => ({
        y: scrollY,
        root: document.documentElement.style.overflow,
        body: document.body.style.overflow,
      })),
      previous,
    );
    assert.equal(
      await trigger.evaluate((node) => node === document.activeElement),
      true,
    );
    await trigger.click();
    assert.equal(
      await dialog
        .locator("[data-modal-body]")
        .evaluate((node) => node.scrollTop),
      0,
      "Reopening starts at the form heading",
    );
    await dialog
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      `PASS ${width}×${height}: real long form, body/boundary/backdrop wheel, stationary header/footer, no overflow, scroll/focus restore and reopen.`,
    );
  }

  const context = await browser.newContext({
    viewport: { width: 900, height: 650 },
  });
  await context.route("**/api/assignments/11/exercise/review", (route) =>
    route.fulfill({
      json: {
        assignmentId: 11,
        maxScore: 30,
        draft: {
          questions: Array.from({ length: 30 }, (_, i) => ({
            id: `q${i}`,
            kind: "SingleChoice",
            prompt: `Question ${i + 1}`,
            context: "",
            options: [
              { id: "A", text: "Option A" },
              { id: "B", text: "Option B" },
            ],
            acceptedAnswers: ["A"],
            points: 1,
            reviewed: true,
          })),
        },
      },
    }),
  );
  // Vite resolves this temporary harness against the same React instance as Modal.
  // It is generated under ignored artifacts and adds no application route.
  await mkdir(new URL("../artifacts/", import.meta.url), { recursive: true });
  await writeFile(
    harnessFile,
    `
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {Modal} from '../src/components/ui/index';
    import {ExercisePreviewModal} from '../src/features/mentor/components/ExercisePreviewModal';
    import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
    const e=React.createElement;
    function App(){const [parent,P]=React.useState(false),[child,C]=React.useState(false),[busy,B]=React.useState(false),[preview,V]=React.useState(false);
      return e('main',{style:{minHeight:2400,padding:24}},
        e('button',{onClick:()=>P(true)},'Open parent'),
        e('button',{onClick:()=>V(true)},'Open exercise preview'),
        e(ExercisePreviewModal,{isOpen:preview,assignmentId:11,title:'Exercise preview',onClose:()=>V(false)}),
        e(Modal,{open:parent,title:'Parent dialog',onClose:()=>P(false),footer:e(React.Fragment,null,
          e('button',{onClick:()=>P(false)},'Close parent'),e('button',{onClick:()=>C(true)},'Open child'))},
          e('input',{'aria-label':'Enabled field'}),
          e('fieldset',{disabled:true},e('input',{'aria-label':'Disabled field'})),
          e('button',{style:{display:'none'}},'Hidden button'),
          e('div',{style:{height:1400}},'Long parent content')),
        e(Modal,{open:child,title:'Child dialog',presentation:'sheet',onClose:busy?undefined:()=>C(false),footer:e('button',{onClick:()=>B(!busy)},busy?'Unlock child':'Lock child')},
          e('button',{onClick:()=>P(false)},'Remove parent while child stays'),e('input',{'aria-label':'Child field'})));
    } createRoot(document.getElementById('root')).render(e(QueryClientProvider,{client:new QueryClient()},e(App)));
    `,
  );
  await context.route("**/__modal-scroll-test", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><link rel="stylesheet" href="/src/index.css"></head><body><div id="root"></div>
      <script type="module">
      import RefreshRuntime from '/@react-refresh';
      RefreshRuntime.injectIntoGlobalHook(window);
      window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;
      window.__vite_plugin_react_preamble_installed__=true;
      await import('/artifacts/${harnessName}');
      </script></body></html>`,
    }),
  );
  const page = await context.newPage();
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto(origin + "/__modal-scroll-test");
  await page.getByRole("button", { name: "Open parent", exact: true }).click();
  const parent = page.getByRole("dialog", {
    name: "Parent dialog",
    exact: true,
  });
  const child = page.getByRole("dialog", { name: "Child dialog", exact: true });
  await parent.getByRole("button", { name: "Open child", exact: true }).focus();
  await page.keyboard.press("Tab");
  assert.equal(
    await parent
      .getByRole("button", { name: "Close dialog", exact: true })
      .evaluate((node) => node === document.activeElement),
    true,
  );
  await page.keyboard.press("Shift+Tab");
  assert.equal(
    await parent
      .getByRole("button", { name: "Open child", exact: true })
      .evaluate((node) => node === document.activeElement),
    true,
  );
  await page.keyboard.press("Enter");
  await child.waitFor();
  await child.getByRole("button", { name: "Lock child", exact: true }).click();
  await page.keyboard.press("Escape");
  assert.equal(await child.isVisible(), true, "Busy top dialog cannot close");
  assert.equal(await parent.isVisible(), true);
  await child
    .getByRole("button", { name: "Unlock child", exact: true })
    .click();
  await page.keyboard.press("Escape");
  await child.waitFor({ state: "hidden" });
  assert.equal(
    await parent.isVisible(),
    true,
    "Escape closes only the top dialog",
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.style.overflow),
    "hidden",
  );
  assert.equal(
    await parent
      .getByRole("button", { name: "Open child", exact: true })
      .evaluate((node) => node === document.activeElement),
    true,
  );
  await parent.getByRole("button", { name: "Open child", exact: true }).click();
  await child
    .getByRole("button", {
      name: "Remove parent while child stays",
      exact: true,
    })
    .click();
  await parent.waitFor({ state: "hidden" });
  assert.equal(
    await page.evaluate(() => document.documentElement.style.overflow),
    "hidden",
    "Out-of-order close must retain the last dialog's lock",
  );
  await page.keyboard.press("Escape");
  await child.waitFor({ state: "hidden" });
  assert.equal(
    await page.evaluate(() => document.documentElement.style.overflow),
    "",
  );
  assert.equal(await page.evaluate(() => document.body.style.overflow), "");
  for (const [width, height] of [
    [375, 667],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page
      .getByRole("button", { name: "Open exercise preview", exact: true })
      .click();
    const preview = page.getByRole("dialog", {
      name: "Exercise preview",
      exact: true,
    });
    await preview
      .getByText("Question 30", { exact: true })
      .waitFor({ state: "attached" });
    await preview.evaluate((node) =>
      Promise.all(
        node
          .getAnimations({ subtree: true })
          .filter(
            (animation) =>
              animation.effect?.getTiming().iterations !== Infinity,
          )
          .map((animation) => animation.finished.catch(() => {})),
      ),
    );
    const original = await bounds(preview),
      closes = preview.getByRole("button", {
        name: "Close Preview",
        exact: true,
      });
    const header = await bounds(closes.first()),
      footer = await bounds(closes.last());
    const scroll = preview.locator(".overflow-y-auto"),
      rect = await bounds(scroll);
    await wheel(
      page,
      (rect.left + rect.right) / 2,
      (rect.top + rect.bottom) / 2,
      5000,
    );
    assert.ok((await scroll.evaluate((node) => node.scrollTop)) > 0);
    await fixed(preview, original, height);
    assert.deepEqual(await bounds(closes.first()), header);
    assert.deepEqual(await bounds(closes.last()), footer);
    assert.ok(
      footer.top >= 0 && footer.bottom <= height,
      "Custom preview footer remains accessible",
    );
    await page.screenshot({
      path: join(output, `exercise-preview-${width}.png`),
    });
    await closes.last().click();
    await preview.waitFor({ state: "hidden" });
  }
  await context.close();
  console.log(
    "PASS shared dialog: nested Escape, busy close guard, focus wrapping/return, scroll lock after out-of-order unmount and custom exercise preview at two widths.",
  );
} finally {
  await browser.close();
  await unlink(harnessFile).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
}
console.log("Screenshots: " + output);
