// Requires the opt-in Helix.LearningAcceptance --serve host and a Vite dev server whose /api points at it
// (see backend/tools/Helix.LearningAcceptance/README.md). No API interception: real login, cookies, API and PostgreSQL.
// Checks the student learning flow on screen: the Learning Hub, the proficiency profile, today's plan and self-study, for a
// student with no placement, one with an open test and one placed, plus the AI questions of self-study; and measures the
// time from a tap on the Hub to the first question.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(root, "artifacts/learning-live");
await fs.mkdir(output, { recursive: true });
const origin = process.env.HELIX_UI_ORIGIN ?? "http://127.0.0.1:4246";
const api = process.env.HELIX_LEARNING_API ?? "http://127.0.0.1:4256";
const budgetMs = Number(process.env.HELIX_FIRST_QUESTION_BUDGET_MS ?? 4000);

// The English texts the app shows, read from its own locale file, so the checks follow copy changes.
const en = JSON.parse(
  await fs.readFile(path.join(root, "src/shared/i18n/locales/en.json"), "utf8"),
);
const tr = (key, params = {}) => {
  const [namespace, rest] = key.split(":");
  const parts = rest.split(".");
  const find = (keys) =>
    keys.reduce(
      (node, part) => (node == null ? node : node[part]),
      en[namespace],
    );
  let text = find(parts);
  if (typeof text !== "string" && params.count !== undefined) {
    const last = parts.at(-1) + (params.count === 1 ? "_one" : "_other");
    text = find([...parts.slice(0, -1), last]);
  }
  assert.equal(typeof text, "string", `missing translation ${key}`);
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) =>
    String(params[name] ?? ""),
  );
};

const fixtureResponse = await fetch(api + "/acceptance/fixture");
assert.equal(fixtureResponse.status, 200, "the acceptance host is not ready");
const fixture = await fixtureResponse.json();
assert.ok(
  fixture.password,
  "the acceptance host has not finished its API checks",
);

const notes = [];
const note = (text) => {
  notes.push(text);
  console.log("PASS LIVE: " + text);
};
const browser = await chromium.launch({
  executablePath:
    process.env.HELIX_CHROME_PATH ??
    (process.platform === "win32"
      ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
      : "/usr/bin/google-chrome"),
  headless: true,
});
const failures = [];
const timings = [];
try {
  // One browser context per student: its own cookies, exactly as a student signing in on their own device.
  async function signIn(person, viewport = { width: 1440, height: 950 }) {
    const context = await browser.newContext({
      viewport,
      locale: "en-US",
      reducedMotion: "reduce",
    });
    await context.addInitScript(() =>
      localStorage.setItem("helix.ui.language.v1", "en"),
    );
    const login = await context.request.post(origin + "/api/auth/login", {
      data: { email: person.email, password: fixture.password },
    });
    assert.equal(
      login.status(),
      200,
      "real sign-in failed for " + person.email,
    );
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.on("pageerror", (error) =>
      failures.push(`${person.email}: page error ${error.message}`),
    );
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (url.pathname.startsWith("/api/") && response.status() >= 500)
        failures.push(
          `${person.email}: ${response.status()} from ${url.pathname}`,
        );
    });
    return { context, page };
  }
  const shot = (page, name) =>
    page.screenshot({ path: path.join(output, `${name}.png`), fullPage: true });
  const noSideScroll = async (page, label) => {
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1,
    );
    assert.equal(overflow, false, `${label}: the page scrolls sideways`);
  };
  // The main button is the filled brand one; a secondary one is drawn on the surface (bg-surface since the 08/12 restyle).
  const filled = async (locator) =>
    ((await locator.getAttribute("class")) ?? "").includes("bg-brand-600");
  const button = (page, key, params) =>
    page.getByRole("button", { name: tr(key, params), exact: true });
  const hub = async (page) => {
    await page.goto(origin + "/student/learning");
    await page.locator("[data-hub-self-study]").first().waitFor();
  };
  const proficiency = async (page) => {
    await page.goto(origin + "/student/proficiency");
    await page.locator("[data-current-level]").waitFor();
  };
  // A question is on screen once the player shows its "Check answer" button.
  // A radio alone proves nothing: the Hub has radio groups of its own.
  const questionShown = (page) => button(page, "selfStudy:player.check");
  const firstOption = (page) =>
    page.getByRole("radio", { disabled: false }).first();

  // Answers every question of the open set with its first option and opens the result.
  async function answerSet(page, onQuestion) {
    for (let question = 1; question <= 25; question += 1) {
      await questionShown(page).waitFor();
      const option = firstOption(page);
      await option.waitFor();
      if (onQuestion) await onQuestion(question);
      await option.click();
      await button(page, "selfStudy:player.check").click();
      const next = button(page, "selfStudy:player.next");
      const result = button(page, "selfStudy:player.seeResult");
      await next.or(result).first().waitFor();
      if (await result.isVisible()) {
        await result.click();
        break;
      }
      await next.click();
    }
    await page
      .getByRole("heading", { name: /^You got \d+ of \d+ right$/ })
      .waitFor();
  }

  // 1. A student with no placement: the Hub and the profile send them to the test; no plan stands in front of it.
  {
    const { context, page } = await signIn(fixture.fresh);
    await hub(page);
    // The Hub's next step is the placement test (its card since the 08/12 restyle), with the reason the planner gave.
    await page
      .getByText(tr("selfStudy:reasons.PlacementNeeded"))
      .first()
      .waitFor();
    assert.equal(
      await page.locator("[data-daily-plan]").count(),
      0,
      "today's plan was shown before the placement test",
    );
    await shot(page, "fresh-hub");
    await proficiency(page);
    assert.equal(
      await page
        .locator("[data-current-level]")
        .getAttribute("data-current-level"),
      "none",
      "the profile showed a level for a student never measured",
    );
    await shot(page, "fresh-proficiency");
    await context.close();
    note(
      "no placement: the Hub asks for the test first, no plan, the profile shows no level",
    );
  }

  // 2. A student whose first test is still open: the Hub's next step is to finish it and its card offers to resume. The profile has
  //    no level yet, and by design sends a first test back to the Hub (it shows retake controls only once a test exists).
  {
    const { context, page } = await signIn(fixture.resume);
    await hub(page);
    await button(page, "assessments:adaptive.resumeTestButton").waitFor();
    await page.getByText(tr("selfStudy:placement.inProgressTitle")).waitFor();
    assert.equal(
      await page.locator("[data-daily-plan]").count(),
      0,
      "today's plan was shown while the first test is open",
    );
    await shot(page, "resume-hub");
    await proficiency(page);
    assert.equal(
      await page
        .locator("[data-current-level]")
        .getAttribute("data-current-level"),
      "none",
      "the profile showed a level before the first test was finished",
    );
    await shot(page, "resume-proficiency");
    await context.close();
    note(
      "first test open: the Hub's next step is to finish it and its card offers to resume; the profile shows no level yet",
    );
  }

  // 3. A placed student during the retake wait: the Hub, the plan and the profile agree on what to practise.
  {
    const skill = fixture.placedSkill;
    const { context, page } = await signIn(fixture.placed);
    await hub(page);
    const plan = page.locator("[data-daily-plan]");
    await plan.waitFor();
    assert.equal(await plan.getAttribute("data-daily-plan-done"), "no");
    const steps = await plan.locator("[data-plan-step]").count();
    assert.ok(steps >= 1, "today's plan has no step");
    await page.locator('[data-hub-self-study="ready"]').waitFor();
    assert.equal(
      await page.locator(`[data-hub-skill="${skill}"][data-suggested]`).count(),
      1,
      `the Hub does not single out ${skill}, the server's first recommendation`,
    );
    await shot(page, "placed-hub");
    await page.setViewportSize({ width: 390, height: 900 });
    await noSideScroll(page, "the Hub on a phone");
    await shot(page, "placed-hub-mobile");
    await page.setViewportSize({ width: 1440, height: 950 });

    await proficiency(page);
    assert.equal(
      await page
        .locator("[data-current-level]")
        .getAttribute("data-current-level"),
      fixture.placedLevel,
      "the profile's level differs from the level the placement saved",
    );
    const practise = page.getByRole("button", {
      name: tr("assessments:adaptive.profile.practiceSkillCta", {
        skill: tr(`selfStudy:skills.${skill}`),
      }),
    });
    await practise.first().waitFor();
    assert.equal(
      await filled(practise.first()),
      true,
      `practising ${skill} is not the profile's main button`,
    );
    await page.locator('[data-retake-state="waiting"]').waitFor();
    await shot(page, "placed-proficiency");
    note(
      `placed at ${fixture.placedLevel}: Hub, plan and profile all point to ${skill}; the retake shows its wait`,
    );

    // One tap from the Hub to the first question, timed on a real new set each time.
    // The plan's own button (since the 08/12 restyle): "Start N Qs now" before any step is done, "Continue" after.
    const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const startLabel = escape(
      tr("studentHome:hub.voyage.ctaSelfStudy", { count: 999 }),
    ).replace("999", "\\d+");
    const planButton = () =>
      plan.getByRole("button", {
        name: new RegExp(
          `^(${startLabel}|${escape(tr("selfStudy:plan.continue"))})$`,
        ),
      });
    const timeFirstQuestion = async (label, tap) => {
      await hub(page);
      const started = Date.now();
      await tap();
      await questionShown(page).waitFor();
      const elapsed = Date.now() - started;
      timings.push({ label, ms: elapsed });
      return elapsed;
    };
    await timeFirstQuestion("plan step 1", () => planButton().click());
    await page.waitForURL(/\/student\/self-study\?session=\d+/);
    await answerSet(page);
    await shot(page, "placed-result");
    await hub(page);
    await plan.waitFor();
    assert.equal(
      await plan.locator('[data-plan-step-done="yes"]').count(),
      1,
      "a finished set did not tick the plan's step after a reload",
    );
    note(
      "the plan's step starts the set in one tap; a finished set ticks the step, also after a reload",
    );
    // The overview reads the same learning snapshot as the Hub (stage 4): the finished set shows there too.
    await page.goto(origin + "/student");
    await page
      .locator('[data-quest-stop="self-study"][data-quest-state="done"]')
      .waitFor();
    note("the overview shows the same finished step as the Hub");

    // Today's plan is multi-skill (self-study, then speaking and listening): a second step is timed only when it is a set too.
    const nextStep = await plan
      .locator('[data-plan-step][data-plan-step-done="no"]')
      .first()
      .getAttribute("data-plan-step")
      .catch(() => null);
    if (steps >= 2 && ["Grammar", "Vocabulary", "Reading"].includes(nextStep)) {
      await timeFirstQuestion("plan step 2", () => planButton().click());
      await answerSet(page);
      await hub(page);
      if (steps === 2) {
        await page.locator('[data-daily-plan-done="yes"]').waitFor();
        note("with every step finished the plan says today is done");
      }
    }
    const other = skill === "Grammar" ? "Vocabulary" : "Grammar";
    await timeFirstQuestion(`${other} card`, () =>
      page.locator(`[data-hub-skill="${other}"]`).click(),
    );
    await page.setViewportSize({ width: 390, height: 900 });
    await noSideScroll(page, "a question on a phone");
    await shot(page, "placed-question-mobile");
    await context.close();
  }

  // 4. Self-study AI switched on: the set made after the background job carries AI questions, each with its label.
  {
    const { context, page } = await signIn(fixture.placedAi);
    await page.goto(
      origin + `/student/self-study?session=${fixture.aiSessionId}`,
    );
    let labelled = 0;
    await answerSet(page, async () => {
      if (
        await page
          .getByText(tr("selfStudy:player.aiBadge"), { exact: true })
          .count()
      )
        labelled += 1;
    });
    assert.equal(
      labelled,
      fixture.aiItems,
      `the set has ${fixture.aiItems} AI questions but ${labelled} showed the AI label`,
    );
    await shot(page, "ai-result");
    await context.close();
    note(
      `self-study AI on: the set after the background job shows ${labelled} AI question(s), each labelled`,
    );
  }

  assert.deepEqual(
    failures,
    [],
    "errors during the run:\n" + failures.join("\n"),
  );
  const sorted = timings.map((t) => t.ms).sort((a, b) => a - b);
  const median = sorted[Math.floor((sorted.length - 1) / 2)];
  const report = {
    origin,
    firstQuestionMs: timings,
    medianMs: median,
    maxMs: sorted.at(-1),
    budgetMs,
    notes,
  };
  await fs.writeFile(
    path.join(output, "report.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(
    `MEASURE: time from a Hub tap to the first question: ${timings.map((t) => `${t.label} ${t.ms} ms`).join(", ")} (median ${median} ms, budget ${budgetMs} ms)`,
  );
  assert.ok(
    median <= budgetMs,
    `the median time to the first question (${median} ms) is over the budget (${budgetMs} ms)`,
  );
  console.log(
    "PASS LIVE: learning flow on the real API and PostgreSQL: Hub, plan, profile and self-study agree for three kinds of student; AI questions are labelled; no API mocks",
  );
} finally {
  await browser.close();
  await fetch(api + "/acceptance/finish", {
    method: "POST",
    headers: { "X-Acceptance-Key": fixture.finishKey },
  }).catch(() => {});
}
