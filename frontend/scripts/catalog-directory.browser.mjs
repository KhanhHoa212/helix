import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(root, "artifacts/catalog-directory");
await fs.mkdir(output, { recursive: true });
const shell = `
import React from 'react';import{createRoot}from'react-dom/client';import{createMemoryRouter,RouterProvider}from'react-router-dom';
import App from '/src/app/App.tsx';
import{catalogPreviewStore as store,registerPreviewAudio}from'/src/features/coordinator/assessments/preview/catalogPreviewStore.ts';
import{createEditorDraft,blankQuestion,questionPayload,setPayload}from'/src/features/coordinator/assessments/editor/catalogEditorModel.ts';
import{changeLanguage}from'/src/shared/i18n/config.ts';
import'@fontsource/inter/400.css';import'@fontsource/inter/500.css';import'@fontsource/inter/600.css';import'@fontsource/inter/700.css';import'/src/index.css';
for(let i=1;i<=1000;i++){
 const d=createEditorDraft('question','Practice',null,'Grammar');
 const q=d.questions[0];q.prompt='Batch fixture question '+String(i).padStart(4,'0')+': choose the correct sentence.';
 q.targetCefr=i%2?'A2':'B1';q.detailLabel=i===1?'Inline editable tag':'Present continuous';
 q.options.forEach((o,j)=>{o.content='Answer choice '+(j+1);o.isCorrect=j===0});q.explanation.rationale='Fixture explanation';
 if(i===2){q.type='MultipleChoice';q.options[1].isCorrect=true;q.options.push(...Array.from({length:3},(_,j)=>({optionKey:String.fromCharCode(69+j),content:j===2?'ExtendedAnswer'.repeat(60):'Additional answer'+String.fromCharCode(10)+'with a second line',isCorrect:false})));} 
 await store.saveQuestionDraft({...questionPayload(q),sourceDocumentName:i===777?'Unique-reference-777.pdf':'Fixture Grammar Workbook.pdf'});
}
const d=createEditorDraft('questionSet','Practice',null,'Listening');
d.title='Listening fixture: campus orientation, study routines and joining international student activities';
d.transcript='The students meet the coordinator in the library. They discuss the orientation timetable and how to join the new study groups.';
d.questions=Array.from({length:80},(_,i)=>{
 const q=blankQuestion('Practice','Listening',i===12?null:'B1');
 q.prompt='Listening task '+(i+1)+(i===74?' orchid-cipher-075':' identify the main purpose of this conversation.');
 q.options.forEach((o,j)=>{o.content='Response '+(j+1);o.isCorrect=j===0});q.explanation.rationale='The speaker states the purpose in the first sentence.';return q;
});
const buffer=new ArrayBuffer(44+8000*2*30),v=new DataView(buffer);const word=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
word(0,'RIFF');v.setUint32(4,buffer.byteLength-8,true);word(8,'WAVE');word(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint32(28,16000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);word(36,'data');v.setUint32(40,buffer.byteLength-44,true);
const url=URL.createObjectURL(new Blob([buffer],{type:'audio/wav'}));
const payload=setPayload(d);payload.stimulus.audioStorageKey='fixture-audio';payload.stimulus.durationSeconds=30;payload.sourceDocumentName='Campus Orientation Listening Handbook.pdf';
registerPreviewAudio('fixture-audio',url);const listening=await store.saveQuestionSetDraft(payload);
const router=createMemoryRouter([{path:'*',element:React.createElement(App,{initialSession:{user:{id:999999,email:'catalog-ui@example.invalid',fullName:'Catalog UI Test',role:'Coordinator',status:'Active'}},restore:false})}],{initialEntries:['/coordinator/question-bank?preview=1&bank=Practice&q=Batch%20fixture&sort=code']});
window.catalogTest={store,router,changeLanguage,listening};createRoot(document.getElementById('root')).render(React.createElement(RouterProvider,{router}));`;
const html =
  '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@catalog-directory-test.js"></script></body></html>';
const vite = await createServer({
  root,
  cacheDir: "artifacts/catalog-directory/.vite",
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "isolated-catalog-directory",
      enforce: "pre",
      resolveId(id) {
        if (id === "/@catalog-directory-test.js")
          return "\0catalog-directory-test.js";
      },
      load(id) {
        if (id === "\0catalog-directory-test.js") return shell;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url !== "/__catalog-directory-test") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            await server.transformIndexHtml("/__catalog-directory-test", html),
          );
        });
      },
    },
  ],
});
const checks = [],
  errors = [],
  catalogRequests = [];
let browser, page;
const note = (text) => {
  checks.push(text);
  console.log(`PASS ${text}`);
};
try {
  await vite.listen();
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ??
      (process.platform === "win32"
        ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
        : "/usr/bin/chromium"),
    headless: true,
  });
  async function context(noObserver = false) {
    const result = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "en-US",
      reducedMotion: "reduce",
    });
    await result.addInitScript((noObserver) => {
      localStorage.setItem("helix.ui.language.v1", "en");
      if (noObserver) window.IntersectionObserver = undefined;
    }, noObserver);
    await result.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (
        url.pathname.startsWith("/api/") ||
        url.pathname.startsWith("/hubs/")
      ) {
        if (url.pathname.includes("question-catalog"))
          catalogRequests.push(url.pathname);
        return route.fulfill({
          status: 404,
          contentType: "application/json",
          body: '{"message":"Isolated UI test; no backend request executed."}',
        });
      }
      if (
        url.hostname !== "127.0.0.1" &&
        !["blob:", "data:"].includes(url.protocol)
      )
        return route.abort();
      return route.continue();
    });
    return result;
  }
  const ctx = await context();
  page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(e.message));
  const address = `http://127.0.0.1:${vite.httpServer.address().port}/__catalog-directory-test`;
  const rows = () => page.locator("[data-catalog-entry]");
  const search = () => page.locator("[data-catalog-bank-search]");
  const count = (n) =>
    page.waitForFunction(
      (n) => document.querySelectorAll("[data-catalog-entry]").length === n,
      n,
    );
  const nav = () => page.locator("[data-catalog-question-nav]:visible");
  const question = () =>
    page.locator('[data-authoring-question] [data-field$=".prompt"]');
  const routeTo = (target) =>
    page.evaluate(
      (target) => window.catalogTest.router.navigate(target),
      target,
    );
  await page.goto(address, { waitUntil: "domcontentloaded", timeout: 30000 });
  await count(20);
  assert.equal(
    await page
      .locator("[data-catalog-progress]")
      .getAttribute("data-total-count"),
    "1000",
  );
  assert.equal(
    await rows().first().locator("[data-catalog-answer]").count(),
    4,
  );
  const card = rows().first();
  assert.doesNotMatch(
    await card.locator("[data-catalog-card-header]").innerText(),
    /Q-\d+|\bv\d+/,
  );
  await card.getByRole("button", { name: /^Preview Q-/ }).click();
  const detail = page.getByRole("dialog", {
    name: "Question details",
    exact: true,
  });
  await detail.waitFor();
  assert.equal(
    await detail.getByText("Question code", { exact: true }).count(),
    1,
  );
  assert.equal(await detail.getByText("Version", { exact: true }).count(), 1);
  assert.ok(
    await detail
      .locator("dd")
      .filter({ hasText: /^Q-\d+$/ })
      .count(),
  );
  await detail.getByRole("button", { name: "Close", exact: true }).click();
  await detail.waitFor({ state: "detached" });
  note(
    "cards prioritize content badges; identity and version remain clearly labelled in details",
  );

  assert.equal(
    await rows()
      .first()
      .locator('[data-catalog-answer][data-correct="true"]')
      .count(),
    1,
  );
  const multiRow = rows().filter({ hasText: "Batch fixture question 0002:" });
  assert.equal(await multiRow.locator("[data-catalog-answer]").count(), 7);
  assert.equal(
    await multiRow
      .locator('[data-catalog-answer][data-correct="true"]')
      .count(),
    2,
  );
  assert.equal(
    await rows()
      .first()
      .locator("[data-catalog-classification]")
      .getByText("Fixture Grammar Workbook.pdf")
      .count(),
    0,
  );
  await page.evaluate(() => window.catalogTest.changeLanguage("vi"));
  await page
    .getByRole("searchbox", {
      name: "Tìm câu hỏi, bộ bài đọc hoặc bài nghe",
      exact: true,
    })
    .waitFor();
  const classification = await rows()
    .first()
    .locator("[data-catalog-classification]")
    .innerText();
  assert.match(classification, /Ngữ pháp/);
  assert.match(classification, /Inline editable tag/);
  assert.equal(
    await rows().first().getByText("Câu hỏi đơn", { exact: true }).count(),
    0,
  );
  assert.ok(
    (await rows().first().innerText()).includes("Batch fixture question 0001:"),
  );
  // Inline detail label edit & search by detailLabel work directly from the card.
  await rows().first().locator("[data-edit-detail-label]").click();
  const inlineInput = rows()
    .first()
    .locator("[data-detail-label-editor] input");
  await inlineInput.fill("Present continuous");
  await inlineInput.press("Enter");
  await page.waitForFunction(() =>
    document
      .querySelector("[data-catalog-classification]")
      ?.textContent?.includes("Present continuous"),
  );
  assert.equal(
    await rows()
      .first()
      .getByRole("list", { name: "Phương án trả lời", exact: true })
      .count(),
    1,
  );
  const sidebar = page.getByRole("complementary", {
    name: "Phân loại nội dung",
    exact: true,
  });
  // CEFR levels belong to one skill, so they only appear under the skill being viewed - never for the whole bank.
  assert.equal(await sidebar.locator("[data-sidebar-skill-cefr]").count(), 0);
  await sidebar.locator('[data-sidebar-skill="Grammar"]').click();
  // Wait for the render, not only the URL: the level pills mount once the skill is the selected one.
  await page.waitForFunction(
    () =>
      window.catalogTest.router.state.location.search.includes(
        "skill=Grammar",
      ) &&
      document
        .querySelector('[data-sidebar-skill="Grammar"]')
        ?.getAttribute("aria-pressed") === "true",
  );
  // PreA1 and A1-C2: one pill per band, all under the selected skill.
  assert.equal(await sidebar.locator("[data-sidebar-skill-cefr]").count(), 7);
  assert.equal(
    await sidebar.locator('[data-sidebar-skill-cefr^="Grammar:"]').count(),
    7,
  );
  assert.equal(
    await page.getByText("Câu hỏi theo mức CEFR").count(),
    0,
    "the overview strip no longer repeats the level filter",
  );
  assert.equal(
    await page.getByRole("combobox", { name: /CEFR/ }).count(),
    1,
    "the filter row carries a CEFR dropdown",
  );
  const grammarA2 = sidebar.locator('[data-sidebar-skill-cefr="Grammar:A2"]');
  assert.match(
    (await grammarA2.getAttribute("aria-label")) ?? "",
    /^A2: \d+ đã duyệt \/ \d+ tổng$/,
  );
  await grammarA2.click();
  await page.waitForFunction(() => {
    const q = window.catalogTest.router.state.location.search;
    return (
      q.includes("skill=Grammar") &&
      q.includes("cefr=A2") &&
      document
        .querySelector('[data-sidebar-skill-cefr="Grammar:A2"]')
        ?.getAttribute("aria-pressed") === "true" &&
      document.querySelector('[data-active-cefr-filter="A2"]')
    );
  });
  assert.ok((await rows().count()) > 0);
  // The active level stays visible and removable next to the other filters, and the pill toggles it off too.
  await page.locator('[data-active-cefr-filter="A2"]').click();
  await page.waitForFunction(() => {
    const q = window.catalogTest.router.state.location.search;
    return (
      q.includes("skill=Grammar") &&
      !q.includes("cefr=") &&
      !document.querySelector("[data-active-cefr-filter]")
    );
  });
  // Wait for the rendered pill state, not only the URL: the next click must hit the handler bound to it.
  const a2Pressed = (pressed) =>
    page.waitForFunction(
      (pressed) =>
        document
          .querySelector('[data-sidebar-skill-cefr="Grammar:A2"]')
          ?.getAttribute("aria-pressed") === String(pressed) &&
        Boolean(document.querySelector("[data-active-cefr-filter]")) ===
          pressed &&
        window.catalogTest.router.state.location.search.includes("cefr=") ===
          pressed,
      pressed,
    );
  await grammarA2.click();
  await a2Pressed(true);
  await grammarA2.click();
  await a2Pressed(false);
  await grammarA2.click();
  await a2Pressed(true);
  note(
    "the sidebar picks a skill and its level pills narrow it by CEFR; the active level shows as a removable chip and the pill toggles it off",
  );
  await sidebar
    .getByRole("button", { name: "Tất cả nội dung" })
    .first()
    .click();
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await multiRow.scrollIntoViewIfNeeded();
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    const iw = await page.evaluate(() => window.innerWidth);
    console.log('Testing width:', width, 'sw:', sw, 'iw:', iw);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    const geometry = await multiRow.evaluate((node) => {
      const card = node.getBoundingClientRect();
      const body = node
        .querySelector("[data-catalog-card-content]")
        .getBoundingClientRect();
      const answers = node
        .querySelector("[data-catalog-answer]")
        .parentElement.getBoundingClientRect();
      const header = node
        .querySelector("[data-catalog-card-header]")
        .getBoundingClientRect();
      return {
        cardRight: card.right,
        bodyRight: body.right,
        answerRight: answers.right,
        headerBottom: header.bottom,
        answerTop: answers.top,
      };
    });
    assert.ok(
      geometry.cardRight - geometry.bodyRight < 20,
      JSON.stringify(geometry),
    );
    assert.ok(
      Math.abs(geometry.bodyRight - geometry.answerRight) < 2,
      JSON.stringify(geometry),
    );
    assert.ok(
      geometry.headerBottom <= geometry.answerTop,
      JSON.stringify(geometry),
    );
    const clipped = await multiRow
      .locator("[data-catalog-answer]")
      .evaluateAll((nodes) =>
        nodes.some((n) => n.scrollWidth > n.clientWidth + 1),
      );
    assert.equal(clipped, false);
  }
  await page.screenshot({ path: path.join(output, "inline-answers-vi.png") });
  await page.evaluate(() => window.catalogTest.changeLanguage("en"));
  await page
    .getByRole("complementary", { name: "Content categories", exact: true })
    .waitFor();
  await page.setViewportSize({ width: 1440, height: 900 });
  await rows().first().scrollIntoViewIfNeeded();
  note(
    "standalone cards show all options, multiple correct answers and long text; Vietnamese taxonomy is concise and searchable without changing learning content",
  );
  const firstRow = await rows().first().elementHandle();
  await page.locator("[data-catalog-batch-sentinel]").scrollIntoViewIfNeeded();
  await count(40);
  assert.ok(
    await firstRow.evaluate(
      (node) => node === document.querySelector("[data-catalog-entry]"),
    ),
  );
  await page.locator("[data-catalog-batch-sentinel]").scrollIntoViewIfNeeded();
  await count(60);
  const ids = await rows().evaluateAll((nodes) =>
    nodes.map((n) => n.dataset.catalogEntry),
  );
  assert.equal(new Set(ids).size, 60);
  note(
    "1,000-entry results append 20 at a time without replacing or duplicating earlier rows",
  );

  const chosen = rows().nth(32);
  await chosen.scrollIntoViewIfNeeded();
  await chosen.getByRole("checkbox").check();
  const chosenId = await chosen.getAttribute("data-catalog-entry");
  const before = await chosen.evaluate((node) => ({
    top: node.getBoundingClientRect().top,
    y: scrollY,
  }));
  await chosen.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  assert.equal(await rows().count(), 60);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await count(60);
  const returned = page.locator(`[data-catalog-entry="${chosenId}"]`);
  await page.waitForFunction(
    ({ id, top }) =>
      Math.abs(
        document
          .querySelector(`[data-catalog-entry="${id}"]`)
          .getBoundingClientRect().top - top,
      ) < 5,
    { id: chosenId, top: before.top },
  );
  assert.equal(await returned.getByRole("checkbox").isChecked(), true);
  note(
    "standalone editor return preserves loaded rows, selection, highlighted record and scroll anchor",
  );

  await search().fill("Unique-reference-777.pdf");
  await count(1);
  assert.ok((await rows().innerText()).includes("question 0777"));
  await search().fill("nonexistent-exact-fixture");
  await count(0);
  await page
    .getByRole("heading", {
      name: "No matching questions or sets",
      exact: true,
    })
    .waitFor();
  await search().fill("Batch fixture");
  await count(20);
  assert.equal(
    await rows().locator('input[type="checkbox"]:checked').count(),
    0,
  );
  // A level arriving without a skill (a bookmarked link) must still show and narrow the list.
  await page.evaluate(() => {
    const params = new URLSearchParams(
      window.catalogTest.router.state.location.search,
    );
    params.set("cefr", "A2");
    return window.catalogTest.router.navigate({ search: params.toString() });
  });
  await page.locator('[data-active-cefr-filter="A2"]').waitFor();
  await count(20);
  await page
    .locator('[data-catalog-progress][data-total-count="500"]')
    .waitFor();
  assert.equal(
    await page
      .locator("[data-catalog-progress]")
      .getAttribute("data-total-count"),
    "500",
  );
  note(
    "search covers undisplayed source documents; query/filter changes reset batches and old selections",
  );

  await routeTo(
    "/coordinator/question-bank?preview=1&bank=Practice&q=orchid-cipher-075",
  );
  await count(1);
  assert.ok(
    (await rows().first().innerText()).includes(
      "Listening task 75 orchid-cipher-075",
    ),
  );
  assert.equal(
    await rows()
      .first()
      .getByRole("list", { name: "Answer options", exact: true })
      .count(),
    1,
  );
  assert.equal(
    await rows().first().locator("[data-catalog-answer]").count(),
    4,
  );
  assert.equal(
    await rows()
      .first()
      .getByRole("button", { name: "View all 80 questions", exact: true })
      .count(),
    1,
  );
  note(
    "Reading/Listening set cards show the matching question with every answer, plus a direct link to the full set",
  );
  await rows()
    .getByRole("button", { name: "Open question 75", exact: true })
    .click();
  await question().waitFor();
  assert.ok((await question().inputValue()).includes("orchid-cipher-075"));
  assert.ok((await nav().innerText()).includes("Question 75 of 80"));
  const audio = page.locator("audio[src]");
  await audio.waitFor();
  await audio.evaluate((node) => {
    window.catalogAudioNode = node;
    node.currentTime = 7;
  });
  const pendingText = "Unsaved change for task 75 orchid-cipher-075";
  await question().fill(pendingText);
  const inSetSearch = nav().getByRole("searchbox");
  await inSetSearch.fill("#2");
  assert.equal(await question().inputValue(), pendingText);
  await nav().getByRole("button", { name: "Question 2", exact: true }).click();
  assert.ok((await question().inputValue()).startsWith("Listening task 2 "));
  assert.ok(
    await audio.evaluate(
      (node) =>
        node === window.catalogAudioNode &&
        Math.abs(node.currentTime - 7) < 0.5,
    ),
  );
  await inSetSearch.fill("#75");
  await inSetSearch.press("Enter");
  assert.equal(await question().inputValue(), pendingText);
  await inSetSearch.fill("impossible-missing-task");
  await nav()
    .getByText(
      "The open question is outside these search results. Your edits are still here.",
      { exact: false },
    )
    .waitFor();
  assert.equal(await question().inputValue(), pendingText);
  await nav()
    .getByRole("button", { name: "Show the open question", exact: true })
    .click();
  await nav().getByRole("combobox").selectOption("incomplete");
  assert.equal(
    await nav()
      .getByRole("button", { name: "Question 13", exact: true })
      .count(),
    1,
  );
  assert.equal(await question().inputValue(), pendingText);
  await nav()
    .getByRole("button", { name: "Clear search and filter", exact: true })
    .click();
  await inSetSearch.fill("#2");
  await inSetSearch.press("Enter");
  await inSetSearch.fill("");
  await nav().getByRole("button", { name: "Question 2", exact: true }).focus();
  await page.keyboard.press("End");
  assert.equal(
    await page.evaluate(() =>
      document.activeElement.getAttribute("aria-label"),
    ),
    "Question 80",
  );
  await page.keyboard.press("Enter");
  assert.ok((await question().inputValue()).startsWith("Listening task 80 "));
  note(
    "80-question set supports quick jump, text/incomplete filters and keyboard navigation while preserving edits and shared audio position",
  );

  await page.getByRole("tab", { name: "Preview", exact: true }).click();
  await nav().getByRole("searchbox").fill("#75");
  await nav().getByRole("searchbox").press("Enter");
  assert.ok(
    (
      await page
        .getByRole("tabpanel", { name: "Preview", exact: true })
        .innerText()
    ).includes(pendingText),
  );
  await page.getByRole("button", { name: "As a student", exact: true }).click();
  await page
    .getByRole("tabpanel", { name: "Preview", exact: true })
    .getByText("Response 1", { exact: true })
    .click();
  await page
    .getByRole("button", {
      name: "Check answer",
      exact: true,
    })
    .click();
  await nav().getByRole("searchbox").fill("#74");
  await nav().getByRole("searchbox").press("Enter");
  assert.equal(
    await page
      .getByRole("button", {
        name: "Check answer",
        exact: true,
      })
      .count(),
    1,
  );
  note(
    "preview shows the selected global question and checking one answer does not reveal the next question",
  );
  await page.getByRole("tab", { name: "Edit content", exact: true }).click();
  await page
    .locator("form footer")
    .getByRole("button", { name: "Save draft", exact: true })
    .click();
  await count(1);
  assert.equal(await search().inputValue(), "orchid-cipher-075");
  assert.ok((await rows().innerText()).includes(pendingText));
  await rows()
    .getByRole("button", { name: /^Preview SET-/ })
    .click();
  await page.getByRole("dialog").waitFor();
  assert.ok((await page.getByRole("dialog").innerText()).includes(pendingText));
  await page.getByRole("button", { name: "Close", exact: true }).click();
  note(
    "saved set returns to the same bank search and quick preview opens its matching question",
  );

  await routeTo(
    "/coordinator/question-bank?preview=1&bank=Practice&sort=recent",
  );
  await count(20);
  await page.locator("[data-catalog-batch-sentinel]").scrollIntoViewIfNeeded();
  await count(40);
  await page.locator("[data-catalog-batch-sentinel]").scrollIntoViewIfNeeded();
  await count(60);
  const fixtureSetId = await page.evaluate(
    () => window.catalogTest.listening.id,
  );
  const setRow = page.locator(`[data-catalog-entry="${fixtureSetId}"]`);
  await setRow.waitFor();
  await setRow.scrollIntoViewIfNeeded();
  const topBeforeBack = await setRow.evaluate(
    (node) => node.getBoundingClientRect().top,
  );
  await setRow.getByRole("button", { name: "Edit", exact: true }).click();
  await question().waitFor();
  await page.evaluate(() => window.catalogTest.router.navigate(-1));
  await setRow.waitFor();
  await count(60);
  await page.waitForFunction(
    ({ id, top }) =>
      Math.abs(
        document
          .querySelector(`[data-catalog-entry="${id}"]`)
          .getBoundingClientRect().top - top,
      ) < 5,
    { id: fixtureSetId, top: topBeforeBack },
  );
  note("browser Back from a set also restores its filtered list and anchor");

  for (const language of ["en", "vi"]) {
    await page.evaluate(
      (lang) => window.catalogTest.changeLanguage(lang),
      language,
    );
    for (const [width, height] of [
      [1440, 900],
      [768, 1024],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await page.screenshot({
        path: path.join(output, `directory-${language}-${width}.png`),
      });
      await setRow
        .getByRole("button", {
          name: language === "en" ? "Edit" : "Chỉnh sửa",
          exact: true,
        })
        .click();
      await question().waitFor();
      if (width < 1024) {
        await page
          .locator("[data-authoring-mobile-nav]")
          .getByRole("button")
          .nth(1)
          .click();
        await nav().waitFor();
        await page.waitForFunction(() => {
          const area = document
            .querySelector("[data-authoring-scroll]")
            .getBoundingClientRect();
          const question = document
            .querySelector("[data-authoring-question]")
            .getBoundingClientRect();
          return (
            question.top >= area.top - 1 && question.top < area.bottom - 20
          );
        });
      }
      const metrics = await page.evaluate(() => ({
        width: innerWidth,
        scroll: document.documentElement.scrollWidth,
        footer: document.querySelector("form footer").getBoundingClientRect()
          .bottom,
      }));
      assert.ok(metrics.scroll <= metrics.width + 1, JSON.stringify(metrics));
      assert.ok(metrics.footer <= height + 1, JSON.stringify(metrics));
      const paneWidth = await page
        .locator("[data-authoring-question]")
        .evaluate((n) => ({ client: n.clientWidth, scroll: n.scrollWidth }));
      assert.ok(
        paneWidth.scroll <= paneWidth.client + 1,
        JSON.stringify(paneWidth),
      );
      await page.screenshot({
        path: path.join(output, `set-${language}-${width}.png`),
      });
      await page.evaluate(() => window.catalogTest.router.navigate(-1));
      await setRow.waitFor();
    }
  }
  note(
    "English/Vietnamese bank and set workspace fit 390, 768 and 1440px without horizontal overflow or clipped footer",
  );

  await routeTo("/coordinator/question-bank?preview=1&bank=Practice&q=Q-01005");
  await count(1);
  await page.evaluate(() => window.catalogTest.changeLanguage("vi"));
  await page
    .getByRole("combobox", { name: "Tất cả trạng thái duyệt", exact: true })
    .waitFor();
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const sample = rows().first();
    await sample.scrollIntoViewIfNeeded();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    assert.doesNotMatch(await sample.innerText(), /q-1005|q1005|#1005|\bv1/);
    assert.ok(
      await sample
        .locator("[data-catalog-card-title]")
        .evaluate((node) => node.scrollHeight <= node.clientHeight + 1),
    );
    await sample.screenshot({
      path: path.join(output, `card-fullwidth-vi-${width}.png`),
    });
  }
  note(
    "answer grid reaches the content edge at desktop/tablet/mobile widths; controls occupy only the header",
  );
  const fallbackContext = await context(true),
    fallback = await fallbackContext.newPage();
  fallback.setDefaultTimeout(12000);
  fallback.on("pageerror", (e) => errors.push(e.message));
  await fallback.goto(address);
  await fallback
    .locator('[data-catalog-progress][data-visible-count="20"]')
    .waitFor();
  await fallback
    .locator("[data-catalog-batch-sentinel]")
    .scrollIntoViewIfNeeded();
  const fallbackRow = fallback.locator("[data-catalog-entry]").nth(18);
  await fallbackRow.scrollIntoViewIfNeeded();
  await fallback.evaluate(() => document.fonts.ready);
  await fallback.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  const fallbackTop = await fallbackRow.evaluate(
    (n) => n.getBoundingClientRect().top,
  );
  await fallback
    .getByRole("button", { name: "Show more (20)", exact: true })
    .evaluate((node) => {
      node.click();
      node.click();
    });
  await fallback
    .locator('[data-catalog-progress][data-visible-count="40"]')
    .waitFor();
  assert.equal(await fallback.locator("[data-catalog-entry]").count(), 40);
  assert.ok(
    Math.abs(
      (await fallbackRow.evaluate((n) => n.getBoundingClientRect().top)) -
        fallbackTop,
    ) < 5,
  );
  await fallbackContext.close();
  note(
    "manual fallback works without IntersectionObserver; duplicate clicks append one batch and keep the anchor",
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(catalogRequests, []);
  note("no uncaught browser errors and no question-catalog API requests");
  await fs.writeFile(
    path.join(output, "results.json"),
    JSON.stringify({ checks, errors, catalogRequests }, null, 2),
  );
} catch (error) {
  if (page) {
    await page
      .screenshot({ path: path.join(output, "failure.png") })
      .catch(() => {});
    await fs.writeFile(
      path.join(output, "failure.txt"),
      `${error.stack}\n${await page
        .locator("body")
        .innerText()
        .catch(() => "")}`,
    );
    await fs.writeFile(
      path.join(output, "layout-failure.json"),
      JSON.stringify(
        await page.evaluate(() => ({
          width: innerWidth,
          document: document.documentElement.scrollWidth,
          overflow: [...document.querySelectorAll("main *")]
            .map((n) => ({
              tag: n.tagName,
              cls: n.className,
              txt: n.textContent.slice(0, 80),
              left: n.getBoundingClientRect().left,
              right: n.getBoundingClientRect().right,
              width: n.getBoundingClientRect().width,
            }))
            .filter((n) => n.right > innerWidth + 1 || n.left < -1)
            .slice(0, 30),
        })),
        null,
        2,
      ),
    );
  }
  throw error;
} finally {
  await browser?.close();
  await vite.close();
}
