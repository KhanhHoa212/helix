// Login presentation and auth-contract regression. Synthetic API/Google fixture;
// never submits credentials to a real account or changes database records.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4213";
const out = path.join(root, "artifacts", "login-layout");
const vite = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4213",
    "--strictPort",
  ],
  {
    cwd: root,
    env: {
      ...process.env,
      VITE_GOOGLE_CLIENT_ID: "login-layout-test.apps.googleusercontent.com",
    },
    stdio: "ignore",
  },
);
const googleFixture = `let settings;
window.google={accounts:{id:{initialize(config){settings=config},renderButton(parent,options){
 const button=document.createElement('button');button.type='button';button.textContent='Continue with Google';
 button.setAttribute('aria-label','Continue with Google');button.dataset.googleSize=options.size;button.dataset.googleAlignment=options.logo_alignment;button.style.cssText='height:'+(options.size==='medium'?32:40)+'px;width:'+options.width+'px;max-width:100%;border:1px solid #cbd5e1;border-radius:4px;background:white;font:500 14px Inter;cursor:pointer';
 button.onclick=()=>settings.callback({credential:'synthetic-google-credential'});parent.replaceChildren(button);
},cancel(){},disableAutoSelect(){}}}};`;
const checks = [];
const errors = [];
let browser;

async function unauthenticatedPage(context, options = {}) {
  const page = await context.newPage();
  const requests = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://accounts.google.com/gsi/client*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: googleFixture,
    }),
  );
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname;
    if (!endpoint.startsWith("/api/")) return route.continue();
    if (endpoint === "/api/auth/refresh")
      return route.fulfill({ json: { isAuthenticated: false } });
    if (endpoint === "/api/auth/login" || endpoint === "/api/auth/google") {
      requests.push({ endpoint, body: request.postDataJSON() });
      if (options.waitForLogin) await options.waitForLogin;
      if (options.success)
        return route.fulfill({
          json: {
            isAuthenticated: true,
            accessToken: "synthetic-login-token",
            user: {
              id: 101,
              email: "learner@example.test",
              fullName: "Login Test",
              role: "Student",
              status: "Active",
            },
          },
        });
      return route.fulfill({
        status: 401,
        json: {
          success: false,
          message: "Email or password is incorrect.",
          errors: [],
        },
      });
    }
    return route.fulfill({
      status: 503,
      json: { success: false, message: "Outside login audit scope." },
    });
  });
  await page.goto(`${origin}/welcome`);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  try {
    await page
      .getByRole("dialog", { name: "Sign in to HELIX" })
      .waitFor({ timeout: 10000 });
  } catch (error) {
    await page.screenshot({
      path: path.join(out, "startup-failure.png"),
      fullPage: true,
    });
    console.error(
      JSON.stringify({
        errors,
        dialogs: await page.locator('[role="dialog"]').evaluateAll((els) =>
          els.map((el) => ({
            label: el.getAttribute("aria-labelledby"),
            text: el.textContent?.slice(0, 300),
          })),
        ),
      }),
    );
    throw error;
  }
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .waitFor();
  await page.waitForFunction(
    () =>
      !document.querySelector("form")?.getAttribute("aria-busy") ||
      document.querySelector("form")?.getAttribute("aria-busy") === "false",
  );
  return { page, requests };
}

try {
  await mkdir(out, { recursive: true });
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {
      /* Vite startup. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert(ready, "Isolated Vite starts");
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const { page, requests } = await unauthenticatedPage(context);
  const googleButton = page.getByRole("button", {
    name: "Continue with Google",
    exact: true,
  });
  assert.equal(
    await googleButton.getAttribute("data-google-size"),
    "medium",
    "Generic Google button does not show a left-aligned personalized account",
  );
  assert.equal(
    await googleButton.getAttribute("data-google-alignment"),
    "center",
    "Logo and text use the official center alignment",
  );
  for (const [width, height] of [
    [375, 812],
    [375, 568],
    [768, 900],
    [1280, 900],
    [1440, 900],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => {
      const button = document.querySelector(".login-google button");
      const container = document.querySelector(".login-google");
      return (
        button &&
        container &&
        button.getBoundingClientRect().width <=
          container.getBoundingClientRect().width
      );
    });
    const geometry = await page.evaluate(() => {
      const card = document
        .querySelector('[role="dialog"]')
        .getBoundingClientRect();
      const submit = document
        .querySelector('button[type="submit"]')
        .getBoundingClientRect();
      const google = document
        .querySelector(".login-google")
        .getBoundingClientRect();
      return {
        width: card.width,
        left: card.left,
        right: card.right,
        top: card.top,
        center: card.left + card.width / 2,
        overflow: document.documentElement.scrollWidth > innerWidth,
        dialogOverflow:
          document.querySelector('[role="dialog"]').scrollWidth > card.width,
        googleBelow: google.top >= submit.bottom,
        headings: document.querySelectorAll("h1").length,
      };
    });
    assert.equal(
      geometry.overflow,
      false,
      `No page overflow at ${width}×${height}`,
    );
    assert.equal(
      geometry.dialogOverflow,
      false,
      `No dialog overflow at ${width}×${height}`,
    );
    if (Math.abs(geometry.center - width / 2) > 1) {
      console.log({ width, height, geometry });
      await page.screenshot({
        path: path.join(out, "geometry-failure.png"),
        fullPage: true,
      });
    }
    assert(
      Math.abs(geometry.center - width / 2) <= 1,
      "Dialog centered horizontally",
    );
    assert(geometry.top >= 0, "Short viewport does not crop top of dialog");
    assert(geometry.googleBelow, "Google is after credentials submit");
    assert.equal(
      geometry.headings,
      1,
      "Only one page h1; backdrop is decorative",
    );
    if (width >= 768)
      assert.equal(geometry.width, 560, "Dialog widened to 560px");
    await page.screenshot({
      path: path.join(out, `${width}-${height}.png`),
      fullPage: true,
    });
  }
  checks.push(
    "six viewports including 375×568; centered 560px card; Google below Sign in; one h1",
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByText("Email", { exact: true }).click();
  assert(
    await page
      .getByRole("textbox", { name: "Email", exact: true })
      .evaluate((el) => document.activeElement === el),
    "Email label focuses input",
  );
  await page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill("learner@example.test");
  await page.keyboard.press("Tab");
  assert.equal(
    await page.evaluate(() => document.activeElement?.getAttribute("name")),
    "password",
  );
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("synthetic-password");
  await page
    .getByRole("button", { name: "Show password", exact: true })
    .click();
  assert.equal(await password.getAttribute("type"), "text");
  await page
    .getByRole("button", { name: "Hide password", exact: true })
    .click();
  assert.equal(await password.getAttribute("type"), "password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Email or password is incorrect." })
    .waitFor();
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].body, {
    email: "learner@example.test",
    password: "synthetic-password",
  });
  checks.push(
    "native label focus, email→password Tab order, visibility toggle, actual credentials contract and error rendering",
  );
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await page.waitForURL("**/forgot-password");
  checks.push("recovery route preserved");
  await page.goto(`${origin}/welcome`);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("button", { name: "Back to welcome", exact: true })
    .click();
  await page.waitForURL("**/welcome");
  await page.locator('[role="dialog"]').waitFor({ state: "detached" });
  assert.equal(await page.locator('[role="dialog"]').count(), 0);
  assert.notEqual(
    await page.evaluate(() => document.body.style.overflow),
    "hidden",
  );
  checks.push("close returns to Welcome and restores document scroll");
  await page.goto(`${origin}/welcome`);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  await page.waitForURL("**/welcome");
  checks.push("Escape close");

  // A normal-motion dialog stays mounted through its exit animation. Reduced
  // motion is covered above; neither mode may leave the body scroll locked.
  const motionContext = await browser.newContext({
    reducedMotion: "no-preference",
  });
  const motion = await unauthenticatedPage(motionContext);
  const animation = await motion.page.locator(".login-card").evaluate((el) => {
    const style = getComputedStyle(el);
    return { name: style.animationName, duration: style.animationDuration };
  });
  assert.deepEqual(animation, { name: "login-card-in", duration: "0.15s" });
  await motion.page
    .getByRole("button", { name: "Back to welcome", exact: true })
    .click();
  await motion.page.waitForURL("**/welcome");
  await motion.page.locator('[role="dialog"]').waitFor({ state: "detached" });
  await motionContext.close();
  checks.push(
    "entry/exit presence in normal motion, instant close with reduced motion",
  );

  let release;
  const waitForLogin = new Promise((resolve) => {
    release = resolve;
  });
  const pendingContext = await browser.newContext({ reducedMotion: "reduce" });
  const pending = await unauthenticatedPage(pendingContext, { waitForLogin });
  await pending.page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill("learner@example.test");
  await pending.page
    .getByLabel("Password", { exact: true })
    .fill("synthetic-password");
  await pending.page
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await pending.page.waitForFunction(
    () =>
      document
        .querySelector('button[type="submit"]')
        ?.getAttribute("aria-busy") === "true",
  );
  await pending.page.keyboard.press("Enter");
  await pending.page.keyboard.press("Enter");
  assert.equal(
    pending.requests.length,
    1,
    "Repeated submits do not start another request",
  );
  assert(
    await pending.page
      .getByRole("textbox", { name: "Email", exact: true })
      .evaluate((el) => el.readOnly),
    "Pending fields do not accept unsent edits",
  );
  assert(
    await pending.page
      .getByRole("button", { name: "Back to welcome", exact: true })
      .isDisabled(),
  );
  assert(
    await pending.page.locator(".login-google").evaluate((el) => el.inert),
  );
  await pending.page.screenshot({ path: path.join(out, "pending.png") });
  release();
  await pending.page
    .getByRole("alert")
    .filter({ hasText: "Email or password is incorrect." })
    .waitFor();
  checks.push(
    "pending gate, duplicate submission guard, no Google/credentials race",
  );
  await pendingContext.close();

  for (const provider of ["credentials", "google"]) {
    const successfulContext = await browser.newContext({
      reducedMotion: "reduce",
    });
    const successful = await unauthenticatedPage(successfulContext, {
      success: true,
    });
    if (provider === "credentials") {
      await successful.page
        .getByRole("textbox", { name: "Email", exact: true })
        .fill("learner@example.test");
      await successful.page
        .getByLabel("Password", { exact: true })
        .fill("synthetic-password");
      await successful.page
        .getByRole("button", { name: "Sign in", exact: true })
        .click();
    } else {
      await successful.page
        .getByRole("button", { name: "Continue with Google", exact: true })
        .click();
    }
    await successful.page.waitForURL("**/student");
    if (provider === "google")
      assert.deepEqual(successful.requests[0], {
        endpoint: "/api/auth/google",
        body: { credential: "synthetic-google-credential" },
      });
    await successfulContext.close();
    checks.push(`${provider} success preserves role-based navigation`);
  }
  assert.deepEqual(errors, [], "No uncaught browser errors");
  await writeFile(
    path.join(out, "report.json"),
    JSON.stringify(
      {
        checks,
        errors,
        note: "Synthetic API and Google SDK fixture; not a live OAuth sign-in.",
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({ passed: checks.length, checks, errors }, null, 2),
  );
} finally {
  await browser?.close();
  vite.kill();
}
