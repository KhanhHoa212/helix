// Routed UI fixtures only: no requests reach the database. Screenshots go to artifacts/vocab-game.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";

const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
const output = path.resolve("artifacts/vocab-game");
await mkdir(output, { recursive: true });
const bank = JSON.parse(
  await readFile(
    "../backend/src/Helix.Application/Features/Vocabulary/Data/toeic-vocabulary.json",
    "utf8",
  ),
);
const lessonWords = (list, lesson) =>
  bank.filter(
    (w) => w.list === list && Math.floor((w.order - 1) / 10) + 1 === lesson,
  );
const word = (w, progress = {}) => ({
  key: `${w.list}-${w.order}`,
  list: w.list,
  lesson: Math.floor((w.order - 1) / 10) + 1,
  word: w.word,
  type: w.type,
  ipa: w.ipa,
  vi: w.vi,
  en: w.en,
  examples: w.examples,
  correctCount: progress.correct ?? 0,
  wrongCount: progress.wrong ?? 0,
  remembered: (progress.correct ?? 0) >= 2,
});
const rules = {
  studyCoinsPerMinute: 2,
  maxStudyMinutesPerLessonPerDay: 30,
  coinsPerCorrect: 3,
  passPercent: 80,
  passBonus: 10,
  perfectBonus: 10,
  maxTestCoins: 50,
};
const summary = (list, lesson, extra = {}) => ({
  list,
  lesson,
  wordCount: 10,
  bestCorrect: 0,
  questionCount: 10,
  stars: 0,
  doneToday: false,
  testCoinsToday: 0,
  studyMinutesToday: 0,
  wordsRemembered: 0,
  ...extra,
});

function overview() {
  const lists = Array.from({ length: 23 }, (_, i) => {
    const list = i + 1;
    const lessons = [1, 2, 3].map((lesson) =>
      summary(
        list,
        lesson,
        list === 1 && lesson === 1
          ? { stars: 3, bestCorrect: 10, doneToday: true, wordsRemembered: 9 }
          : list === 1 && lesson === 2
            ? { stars: 2, bestCorrect: 8, wordsRemembered: 6 }
            : list === 2 && lesson === 1
              ? { stars: 1, bestCorrect: 6, wordsRemembered: 3 }
              : {},
      ),
    );
    return {
      list,
      previewWords: bank
        .filter((w) => w.list === list)
        .slice(0, 4)
        .map((w) => w.word),
      lessons,
      stars: lessons.reduce((s, l) => s + l.stars, 0),
      wordsRemembered: lessons.reduce((s, l) => s + l.wordsRemembered, 0),
      wordCount: 30,
    };
  });
  return {
    lists,
    wordsRemembered: 18,
    wordsSeen: 30,
    totalWords: 690,
    coinsToday: 84,
    pendingCoins: 0,
    hasDolphin: true,
    coinBalance: 120,
    rules,
  };
}

function buildTest(list, lesson) {
  const words = lessonWords(list, lesson);
  const pool = bank.filter((w) => w.list === list);
  const kinds = [
    "meaning",
    "cloze",
    "word",
    "listen",
    "spell",
    "meaning",
    "cloze",
    "word",
    "listen",
    "cloze",
  ];
  return words.map((w, i) => {
    const kind = kinds[i];
    const others = pool.filter((o) => o.word !== w.word).slice(i, i + 3);
    const pick =
      kind === "meaning" || kind === "listen" ? (x) => x.vi : (x) => x.word;
    const options = [...others.map(pick)];
    const correctOption = i % 4;
    options.splice(correctOption, 0, pick(w));
    const example = w.examples.find((e) =>
      new RegExp(`\\b${w.word}\\b`, "i").test(e.en),
    );
    const useCloze = kind === "cloze" && example;
    return {
      id: i + 1,
      kind: kind === "cloze" && !example ? "word" : kind,
      wordKey: `${w.list}-${w.order}`,
      prompt:
        kind === "meaning"
          ? w.word
          : kind === "word" ||
              kind === "spell" ||
              (kind === "cloze" && !example)
            ? w.vi
            : null,
      hint:
        kind === "meaning"
          ? w.ipa
          : kind === "spell"
            ? w.word
                .split("")
                .map((c, j, a) => (j === 0 || j === a.length - 1 ? c : "_"))
                .join(" ")
            : kind === "word"
              ? w.type
              : null,
      sentence: useCloze
        ? example.en.replace(new RegExp(`\\b${w.word}\\b`, "i"), "_____")
        : null,
      sentenceVi: useCloze ? example.vi : null,
      speak: kind === "listen" ? w.word : null,
      options: kind === "spell" ? [] : options,
      correctOption: kind === "spell" ? null : correctOption,
      correctText: kind === "spell" ? w.word : null,
      source: w,
    };
  });
}

/** What the browser is allowed to see: no answers or word keys. */
function publicQuestion(question) {
  const visible = { ...question };
  for (const key of ["correctOption", "correctText", "source", "wordKey"])
    delete visible[key];
  return visible;
}

const browser = await chromium.launch({ channel: "chrome", headless: true });

async function open(width) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    reducedMotion: width > 800 ? "no-preference" : "reduce",
  });
  await installFixtures(context, "Student");
  await context.addInitScript(() => {
    localStorage.setItem("helix.ui.language.v1", "vi");
    if (window.speechSynthesis) window.speechSynthesis.speak = () => undefined;
  });
  // Students reach learning pages only after adopting a dolphin (StudentPondGate).
  await context.route("**/api/student/pond**", (route) => {
    const endpoint = new URL(route.request().url()).pathname.split("/").at(-1);
    if (endpoint === "check-in")
      return route.fulfill({
        json: {
          newLoginCoins: 0,
          studiedToday: true,
          creditedCoins: 0,
          pendingCoins: 0,
          coinBalance: 120,
          streak: 3,
          streakDay: 3,
          chestSkin: null,
          chestCoins: 0,
        },
      });
    return route.fulfill({
      json: {
        dolphin: {
          id: 1,
          name: "Phin",
          species: "bottlenose",
          weightGrams: 9000,
          storedNutritionGrams: 0,
          stage: "baby",
          coinBalance: 120,
          coinsEarnedTotal: 300,
          checkInStreak: 3,
          checkedInToday: true,
          adoptedAt: "2026-11-01T00:00:00Z",
          equipment: { skin: "ocean", background: "lagoon", decor: [] },
        },
        species: [],
        items: [],
        recentEntries: [],
        rank: 1,
        totalDolphins: 1,
        claimedRewards: [],
        decorSlots: 17,
        nextUpgrade: null,
      },
    });
  });
  let questions = [];
  const answers = new Map();
  let pings = 0;
  await context.route("**/api/student/vocab**", async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname.replace(/^.*\/api\/student\/vocab/, "");
    const method = route.request().method();
    const json = (body) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (method === "GET" && (p === "" || p === "/")) return json(overview());
    if (method === "GET" && p === "/notebook") {
      const words = bank
        .slice(0, 14)
        .map((w, i) => word(w, { correct: i % 3, wrong: i % 2 }));
      return json({
        words,
        remembered: words.filter((w) => w.remembered).length,
        learning: words.filter((w) => !w.remembered).length,
      });
    }
    const lessonMatch = p.match(/^\/lists\/(\d+)\/lessons\/(\d+)$/);
    if (method === "GET" && lessonMatch) {
      const [list, lesson] = [Number(lessonMatch[1]), Number(lessonMatch[2])];
      return json({
        list,
        lesson,
        words: lessonWords(list, lesson).map((w) => word(w)),
        summary: summary(
          list,
          lesson,
          list === 1 && lesson === 1 ? { doneToday: true, stars: 3 } : {},
        ),
      });
    }
    if (method === "POST" && p === "/study")
      return json({
        sessionId: "11111111-1111-1111-1111-111111111111",
        activeSeconds: 0,
        rewardedMinutes: 0,
        sessionCoins: 0,
        minutesLeftToday: 10,
        creditedCoins: 0,
        pendingCoins: 0,
        coinBalance: 120,
      });
    if (method === "POST" && p.endsWith("/ping")) {
      pings += 1;
      return json({
        sessionId: "11111111-1111-1111-1111-111111111111",
        activeSeconds: 75 + pings * 15,
        rewardedMinutes: 1,
        sessionCoins: 2,
        minutesLeftToday: 9,
        creditedCoins: 2,
        pendingCoins: 0,
        coinBalance: 122,
      });
    }
    if (method === "POST" && p === "/tests") {
      const body = route.request().postDataJSON();
      questions = buildTest(body.list, body.lesson);
      answers.clear();
      return json({
        attemptId: "22222222-2222-2222-2222-222222222222",
        list: body.list,
        lesson: body.lesson,
        questions: questions.map(publicQuestion),
        coinsAlreadyToday: 0,
        maxCoins: 50,
        expiresAt: "2030-01-01T00:00:00Z",
      });
    }
    if (method === "POST" && p.endsWith("/answers")) {
      const body = route.request().postDataJSON();
      const q = questions.find((x) => x.id === body.questionId);
      const correct =
        q.kind === "spell"
          ? (body.text ?? "").trim().toLowerCase() ===
            q.correctText.toLowerCase()
          : body.choice === q.correctOption;
      answers.set(q.id, correct);
      return json({
        questionId: q.id,
        correct,
        correctOption: q.correctOption,
        correctText: q.correctText,
        word: word(q.source),
        answeredCount: answers.size,
        correctCount: [...answers.values()].filter(Boolean).length,
      });
    }
    if (method === "POST" && p.endsWith("/finish")) {
      const correct = [...answers.values()].filter(Boolean).length;
      return json({
        attemptId: "22222222-2222-2222-2222-222222222222",
        list: 2,
        lesson: 2,
        correct,
        total: 10,
        perfect: correct === 10,
        passed: correct >= 8,
        stars: correct === 10 ? 3 : correct >= 8 ? 2 : correct >= 5 ? 1 : 0,
        earnedCoins:
          correct * 3 + (correct >= 8 ? 10 : 0) + (correct === 10 ? 10 : 0),
        rawCoins: 0,
        coinsAlreadyToday: 0,
        tooFast: false,
        expired: false,
        doneForToday: correct === 10,
        creditedCoins: 34,
        pendingCoins: 0,
        coinBalance: 156,
        review: questions.map((q) => ({
          questionId: q.id,
          kind: q.kind,
          correct: answers.get(q.id) ?? false,
          word: word(q.source, { correct: answers.get(q.id) ? 2 : 0 }),
        })),
      });
    }
    return route.fulfill({ status: 404, body: "{}" });
  });
  const page = await context.newPage();
  return { context, page, questions: () => questions };
}

const shot = (page, name) =>
  page.screenshot({ path: path.join(output, `${name}.png`), fullPage: false });

for (const width of [1280, 390]) {
  const tag = width > 800 ? "desktop" : "mobile";
  const { context, page, questions } = await open(width);
  await page.goto(`${origin}/student/games`);
  await page.getByRole("heading", { name: "Góc chơi", exact: true }).waitFor();
  await page.getByRole("heading", { name: "Săn từ", exact: true }).waitFor();
  assert.equal(
    await page.locator('header a[href="/student/vocab"]').count(),
    0,
    "vocabulary is no longer a top-level header item",
  );
  assert.ok(
    await page.getByRole("link", { name: "Ôn từ đã học", exact: true }).count(),
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await shot(page, `${tag}-0-arcade`);
  await page.getByRole("link", { name: "Chọn chủ đề", exact: true }).click();
  await page.waitForURL("**/student/vocab");
  await page.getByRole("heading", { level: 1 }).waitFor();
  await shot(page, `${tag}-1-map`);
  await page
    .getByRole("heading", { name: /Luật chơi/ })
    .scrollIntoViewIfNeeded();
  await shot(page, `${tag}-1b-rules`);
  await page.screenshot({
    path: path.join(output, `${tag}-1-map-full.png`),
    fullPage: true,
  });

  await page.goto(`${origin}/student/vocab/1/1`);
  await page
    .getByText(/Mai quay|tomorrow/i)
    .first()
    .waitFor();
  await shot(page, `${tag}-2-rest`);

  await page.goto(`${origin}/student/vocab/2/2`);
  await page.getByRole("button", { name: /Bắt đầu học/ }).click();
  await page.getByRole("button", { name: /Lật thẻ/ }).waitFor();
  await shot(page, `${tag}-3-card-front`);
  await page.getByRole("button", { name: /Lật thẻ/ }).click();
  await page.waitForTimeout(300);
  await shot(page, `${tag}-4-card-back`);
  for (let i = 0; i < 10; i++) {
    if (i > 0) await page.getByRole("button", { name: /Lật thẻ/ }).click();
    await page.getByRole("button", { name: "Nhớ rồi!" }).click();
    await page.waitForTimeout(250);
  }
  await page.getByRole("button", { name: /Làm bài test trí nhớ/ }).waitFor();
  await shot(page, `${tag}-5-deck-done`);
  await page.getByRole("button", { name: /Làm bài test trí nhớ/ }).click();
  await page.getByRole("button", { name: "Kiểm tra" }).waitFor();

  for (let i = 0; i < 10; i++) {
    const q = questions()[i];
    if (q.kind === "spell") {
      await page
        .getByPlaceholder(/Gõ từ/)
        .fill(i === 4 ? q.correctText : "wrong");
    } else {
      const pick = i === 1 ? (q.correctOption + 1) % 4 : q.correctOption;
      await page
        .locator("form button[type=button]")
        .filter({ hasText: new RegExp(`^${pick + 1}`) })
        .first()
        .click();
    }
    if (i === 0 || i === 1 || i === 2 || i === 4)
      await shot(page, `${tag}-6-q${i + 1}-${q.kind}`);
    await page.getByRole("button", { name: "Kiểm tra" }).click();
    await page.getByRole("button", { name: /Tiếp tục|Xem kết quả/ }).waitFor();
    if (i <= 1) await shot(page, `${tag}-7-feedback-${i + 1}`);
    await page.getByRole("button", { name: /Tiếp tục|Xem kết quả/ }).click();
  }
  await page.getByText(/Các từ trong bài test/).waitFor();
  if (width > 800) {
    await page.waitForTimeout(1100);
    await shot(page, `${tag}-8a-coins-flying`);
    await page.waitForTimeout(1300);
  }
  await shot(page, `${tag}-8-result`);
  await page.getByRole("button", { name: /Luật chơi/ }).click();
  await page.getByRole("dialog").waitFor();
  await shot(page, `${tag}-8b-rules-dialog`);
  await page.keyboard.press("Escape");

  await page.goto(`${origin}/student/vocab/notebook`);
  await page.getByRole("heading", { name: /Sổ từ/ }).waitFor();
  await shot(page, `${tag}-9-notebook`);
  await context.close();
}

await browser.close();
assert.ok(true);
console.log(`Vocabulary screenshots saved to ${output}`);
