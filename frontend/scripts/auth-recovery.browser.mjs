// Real routed auth UI with isolated HTTP responses. No emails or real account mutations.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const origin = process.env.HELIX_WORKSPACE_ORIGIN || "http://127.0.0.1:5173";
const output = join(tmpdir(), "helix-auth-recovery-20261027");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const width of [375, 768, 1440, 1920]) {
    const context = await browser.newContext({
      viewport: { width, height: 850 },
      reducedMotion: "reduce",
    });
    await installFixtures(context, "Mentor");
    await context.route("https://accounts.google.com/**", (route) =>
      route.abort(),
    );
    await context.addInitScript(() => {
      window.__signInDialogSeen = false;
      new MutationObserver(() => {
        for (const dialog of document.querySelectorAll('[role="dialog"]'))
          if (
            document.getElementById(dialog.getAttribute("aria-labelledby"))
              ?.textContent === "Sign in to HELIX"
          )
            window.__signInDialogSeen = true;
      }).observe(document, { childList: true, subtree: true });
    });
    let active = false,
      releaseForgot,
      releaseReset,
      onForgotStart = () => {},
      onResetStart = () => {};
    const user = {
      id: 7,
      role: "Mentor",
      status: "Active",
      fullName: "Recovery Reviewer",
      email: "reviewer@example.test",
    };
    const writes = [],
      errors = [];
    let forgotCount = 0,
      resetCount = 0;
    await context.route("**/api/auth/**", async (route) => {
      const request = route.request(),
        path = new URL(request.url()).pathname;
      if (path === "/api/auth/refresh")
        return route.fulfill({
          json: active
            ? { isAuthenticated: true, accessToken: "synthetic", user }
            : { isAuthenticated: false },
        });
      const body = request.postDataJSON();
      writes.push({ path, body });
      if (path === "/api/auth/login") {
        active = true;
        return route.fulfill({
          json: { isAuthenticated: true, accessToken: "synthetic", user },
        });
      }
      if (path === "/api/auth/logout") {
        active = false;
        return route.fulfill({ json: { success: true } });
      }
      if (path === "/api/auth/forgot-password") {
        forgotCount++;
        if (forgotCount === 1)
          return route.fulfill({
            status: 503,
            json: { message: "Reset email service is unavailable. Try again." },
          });
        await new Promise((resolve) => {
          releaseForgot = resolve;
          onForgotStart();
        });
        return route.fulfill({
          json: {
            success: true,
            message: "If the account exists, a reset link was sent.",
          },
        });
      }
      if (path === "/api/auth/reset-password") {
        resetCount++;
        if (resetCount === 1)
          return route.fulfill({
            status: 400,
            json: { message: "Reset link expired. Request a new link." },
          });
        await new Promise((resolve) => {
          releaseReset = resolve;
          onResetStart();
        });
        return route.fulfill({ json: { success: true } });
      }
      if (path === "/api/auth/setup-password")
        return route.fulfill({ json: { success: true } });
      throw new Error("Unexpected auth request: " + path);
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on("pageerror", (error) => errors.push(error.message));
    const signIn = async () => {
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page
        .getByRole("dialog", { name: "Sign in to HELIX", exact: true })
        .waitFor();
    };
    const welcome = async () => {
      await page.waitForURL("**/welcome");
      await page
        .getByRole("button", { name: "Sign in", exact: true })
        .waitFor();
      assert.equal(await page.getByRole("dialog").count(), 0);
      assert.equal(
        await page.evaluate(() => window.__signInDialogSeen),
        false,
        "No sign-in dialog flash during automatic navigation/reload",
      );
    };
    const contained = async () => {
      const geometry = await page.getByRole("dialog").evaluate((node) => {
        const r = node.getBoundingClientRect();
        return {
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right,
          overflow: node.scrollWidth > node.clientWidth,
        };
      });
      assert.ok(geometry.top >= 0 && geometry.bottom <= 850);
      assert.ok(geometry.left >= 0 && geometry.right <= width);
      assert.equal(geometry.overflow, false);
      assert.equal(await page.locator("h1").count(), 1);
    };

    await page.goto(origin + "/login");
    await welcome();
    await signIn();
    await page.reload();
    await welcome();
    await page.goto(
      origin + "/mentor/classes/1?view=session&tab=materials#notes",
    );
    await welcome();
    await signIn();
    await page
      .getByRole("textbox", { name: "Email", exact: true })
      .fill(user.email);
    await page
      .getByLabel("Password", { exact: true })
      .fill("synthetic-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL(
      "**/mentor/classes/1?view=session&tab=materials#notes",
    );
    await page
      .getByText("Welcome back, Recovery Reviewer!", { exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByText("Welcome back, Recovery Reviewer!", { exact: true })
        .count(),
      1,
    );
    await page.reload();
    await page.locator('button[aria-controls="role-menu"]').waitFor();
    assert.equal(
      await page
        .getByText("Welcome back, Recovery Reviewer!", { exact: true })
        .count(),
      0,
    );
    await page.locator('button[aria-controls="role-menu"]').click();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.waitForURL("**/welcome");
    await page
      .getByText("See you soon, Recovery Reviewer!", { exact: true })
      .waitFor();
    assert.equal(await page.getByRole("dialog").count(), 0);
    await page.reload();
    await welcome();
    assert.equal(
      await page
        .getByText("See you soon, Recovery Reviewer!", { exact: true })
        .count(),
      0,
    );

    await signIn();
    await page
      .getByRole("link", { name: "Forgot password?", exact: true })
      .click();
    await page
      .getByRole("heading", {
        name: "Forgot your password?",
        exact: true,
        level: 1,
      })
      .waitFor();
    await contained();
    const email = page.getByRole("textbox", { name: /^Email/ });
    assert.equal(
      await email.evaluate((node) => node === document.activeElement),
      true,
    );
    const address =
      "a.long.email.address.for.layout.review.without.truncation@example.test";
    await email.fill(address);
    await page
      .getByRole("button", { name: "Send reset link", exact: true })
      .click();
    await page
      .getByText("Reset email service is unavailable. Try again.", {
        exact: true,
      })
      .waitFor();
    assert.equal(await email.inputValue(), address);
    const forgotStarted = new Promise((resolve) => {
      onForgotStart = resolve;
    });
    await page
      .getByRole("button", { name: "Send reset link", exact: true })
      .click();
    await forgotStarted;
    assert.equal(await email.isDisabled(), true);
    await page.keyboard.press("Escape");
    assert.equal(new URL(page.url()).pathname, "/forgot-password");
    await page
      .locator("form")
      .evaluate((form) =>
        form.dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        ),
      );
    assert.equal(
      forgotCount,
      2,
      "Pending recovery cannot send a duplicate email",
    );
    assert.equal(
      await page
        .getByRole("link", { name: "Back to sign in", exact: true })
        .getAttribute("aria-disabled"),
      "true",
    );
    releaseForgot();
    await page
      .getByRole("heading", {
        name: "Check your inbox.",
        exact: true,
        level: 1,
      })
      .waitFor();
    await page.getByText(address, { exact: true }).waitFor();
    await contained();
    await page.screenshot({
      path: join(output, `forgot-success-${width}.png`),
    });
    await page
      .getByRole("button", { name: "Send another link", exact: true })
      .click();
    await page
      .getByRole("heading", {
        name: "Forgot your password?",
        exact: true,
        level: 1,
      })
      .waitFor();
    assert.equal(await email.inputValue(), address);
    await page.screenshot({ path: join(output, `forgot-${width}.png`) });
    await page
      .getByRole("link", { name: "Back to sign in", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Sign in to HELIX", exact: true })
      .waitFor();

    await page.goto(origin + "/reset-password");
    await page
      .getByRole("heading", {
        name: "Invalid reset link.",
        exact: true,
        level: 1,
      })
      .waitFor();
    assert.equal(resetCount, 0);
    await page
      .getByRole("link", { name: "Request new link", exact: true })
      .click();
    await page
      .getByRole("heading", {
        name: "Forgot your password?",
        exact: true,
        level: 1,
      })
      .waitFor();
    await page.goto(origin + "/reset-password?token=synthetic-reset-token");
    await page
      .getByRole("heading", {
        name: "Create a new password.",
        exact: true,
        level: 1,
      })
      .waitFor();
    const password = page.getByLabel("New password", { exact: true });
    const confirm = page.getByLabel("Confirm new password", { exact: true });
    await password.fill("synthetic-new-password");
    await confirm.fill("does-not-match");
    await page
      .getByRole("button", { name: "Reset password", exact: true })
      .click();
    await page.getByText("Passwords do not match.", { exact: true }).waitFor();
    assert.equal(resetCount, 0);
    await confirm.fill("synthetic-new-password");
    await page
      .getByRole("button", { name: "Show password", exact: true })
      .click();
    assert.equal(await password.getAttribute("type"), "text");
    await page
      .getByRole("button", { name: "Hide password", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Reset password", exact: true })
      .click();
    await page
      .getByText("Reset link expired. Request a new link.", { exact: true })
      .waitFor();
    assert.equal(await password.inputValue(), "synthetic-new-password");
    const resetStarted = new Promise((resolve) => {
      onResetStart = resolve;
    });
    await page
      .getByRole("button", { name: "Reset password", exact: true })
      .click();
    await resetStarted;
    assert.equal(await password.isDisabled(), true);
    await page.keyboard.press("Escape");
    assert.equal(new URL(page.url()).pathname, "/reset-password");
    await page
      .locator("form")
      .evaluate((form) =>
        form.dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        ),
      );
    assert.equal(resetCount, 2);
    releaseReset();
    await page
      .getByRole("heading", {
        name: "Password updated.",
        exact: true,
        level: 1,
      })
      .waitFor();
    await contained();
    assert.equal(await page.locator('input[type="password"]').count(), 0);
    await page
      .getByRole("link", { name: "Sign in with new password", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Sign in to HELIX", exact: true })
      .waitFor();
    assert.deepEqual(
      writes.find((write) => write.path === "/api/auth/reset-password").body,
      { token: "synthetic-reset-token", newPassword: "synthetic-new-password" },
    );
    await page.goto(
      origin + "/auth/setup-password?token=synthetic-activation-token",
    );
    await page
      .getByRole("heading", { name: "Set up password", exact: true, level: 1 })
      .waitFor();
    await contained();
    await page
      .getByLabel("New password", { exact: true })
      .fill("synthetic-activation-password");
    await page
      .getByLabel("Confirm password", { exact: true })
      .fill("synthetic-activation-password");
    await page
      .getByRole("button", { name: "Activate account", exact: true })
      .click();
    await page
      .getByRole("heading", {
        name: "Account activated!",
        exact: true,
        level: 1,
      })
      .waitFor();
    await page
      .getByRole("button", { name: "Sign in now", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Sign in to HELIX", exact: true })
      .waitFor();
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      `PASS ${width}px: explicit sign-in only, reload/guest/logout Welcome, safe return, greetings once, recovery errors/busy/retry, reset/activation and responsive layout.`,
    );
  }
} finally {
  await browser.close();
}
console.log("Screenshots: " + output);
