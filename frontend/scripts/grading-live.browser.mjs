// Requires the opt-in Helix.GradingAcceptance --serve host and Vite targeting its API.
// No API interception. Only this host's uniquely isolated fixtures are modified.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const origin = "http://127.0.0.1:4240";
const fixtureResponse = await fetch("http://127.0.0.1:4254/acceptance/fixture");
assert.equal(fixtureResponse.status, 200);
const fixture = await fixtureResponse.json();
const browser = await chromium.launch({
  executablePath:
    process.env.HELIX_CHROME_PATH ||
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 950 },
  });
  const login = await context.request.post(origin + "/api/auth/login", {
    data: { email: fixture.mentor.email, password: fixture.password },
  });
  assert.equal(login.status(), 200);
  const session = await login.json();
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (failure) => errors.push(failure.message));
  await page.goto(
    origin + "/mentor/grading?assignmentId=" + fixture.assignmentId,
  );
  await page
    .getByRole("button", { name: "Review & grade", exact: true })
    .click();
  const review = page.getByRole("dialog", {
    name: "Review submission",
    exact: true,
  });
  await review
    .getByText("My favourite animal is a cat. It is friendly.", { exact: true })
    .waitFor();
  await review.getByText("grading-verification.pdf", { exact: true }).waitFor();
  await review
    .getByRole("spinbutton", { name: "Score", exact: true })
    .fill("9.25");
  await review
    .getByRole("textbox", { name: "Feedback", exact: true })
    .fill("Live interface review: clear examples and accurate grammar.");
  await review
    .getByRole("textbox", { name: "Correction reason", exact: true })
    .fill("Rechecked the rubric through the live grading interface.");
  await review.getByRole("button", { name: "Save grade", exact: true }).click();
  await review.waitFor({ state: "hidden" });
  const headers = { Authorization: "Bearer " + session.accessToken };
  const persisted = await context.request.get(
    `${origin}/api/submissions/${fixture.submissionId}`,
    { headers },
  );
  assert.equal(persisted.status(), 200);
  const detail = await persisted.json();
  assert.equal(detail.currentGrade.score, 9.25);
  assert.equal(detail.status, "Returned");
  await page.reload();
  await page
    .getByRole("button", { name: "Review & grade", exact: true })
    .click();
  assert.equal(
    await review
      .getByRole("spinbutton", { name: "Score", exact: true })
      .inputValue(),
    "9.25",
  );
  assert.equal(
    await review
      .getByRole("textbox", { name: "Feedback", exact: true })
      .inputValue(),
    detail.currentGrade.feedback,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS LIVE: real login/refresh, submitted text/file display, UI correction before deadline, PostgreSQL read-back and browser reload; no API mocks",
  );
} finally {
  await browser.close();
}
