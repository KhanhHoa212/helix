import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright-core";

/**
 * The speaking call and its voice, in a real browser: a conversation that is resumed stays silent
 * until "Continue", a new conversation reads its opening line once, and leaving or switching a
 * conversation never leaves two voices playing.
 */
const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(root, "artifacts/ai-call-audio");
await fs.mkdir(output, { recursive: true });

// Four seconds of silence: long enough to still be playing when the test acts.
const wav = (() => {
  const rate = 8000;
  const samples = rate * 4;
  const buffer = Buffer.alloc(44 + samples, 128);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + samples, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(samples, 40);
  return buffer;
})();

const shell = `import React from'react';import{createRoot}from'react-dom/client';
import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
import'/src/shared/i18n/config.ts';
import{AiRoleplayWorkspace}from'/src/features/student/ai-practice/components/AiRoleplayWorkspace.tsx';
import{DEFAULT_SCENARIOS}from'/src/features/student/ai-practice/data/scenarios.ts';
const h=React.createElement,scenario=DEFAULT_SCENARIOS[0];
const turn=(id,role,content)=>({id,role,content,createdAt:'2026-01-01T00:00:00Z'});
const session=(id,turns)=>({id,scenarioId:scenario.id,scenarioTitle:scenario.title,cefrLevel:'B1',status:'Active',turns});
const OPENING=turn('o1','assistant','Hi there, how was your day today?');
const RESUMED=[OPENING,turn('u1','user','It was fine'),turn('a2','assistant','Glad to hear it. What did you do?')];
const context={effectiveCefrLevel:'B1',effectiveCourseLevel:'Intermediate',learningGoals:[],deviceAvailability:[],weakestSkill:null,activeWeaknesses:[],lastMentorFeedback:null,speakingLevel:'B1'};
const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
function Harness(){
  const[state,setState]=React.useState({session:null,turns:[]});
  window.__swap=(id,turns)=>setState({session:session(id,turns),turns});
  window.__leave=()=>setState({session:null,turns:[]});
  const onStartSession=async()=>{
    await new Promise(r=>setTimeout(r,30));
    const resumed=window.__next==='resume';
    const s=resumed?session(7,RESUMED):session(8,[OPENING]);
    setState({session:s,turns:s.turns});
    return{session:s,isResumed:resumed};
  };
  return h(AiRoleplayWorkspace,{context,session:state.session,selectedScenario:state.session?scenario:null,turns:state.turns,isLoadingSession:false,isSendingTurn:false,sessionError:null,onStartSession,onResetSession:async()=>null,onSendTurn:async()=>{},onBackToHub:()=>{}});
}
createRoot(document.getElementById('root')).render(h(QueryClientProvider,{client},h(Harness)));`;
const html =
  '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@call-audio.js"></script></body></html>';

const vite = await createServer({
  root,
  cacheDir: "artifacts/ai-call-audio/.vite",
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "call-audio-test",
      enforce: "pre",
      resolveId(id) {
        if (id === "/@call-audio.js") return "\0call-audio.js";
      },
      load(id) {
        if (id === "\0call-audio.js") return shell;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url !== "/__call-audio") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(await server.transformIndexHtml("/__call-audio", html));
        });
      },
    },
  ],
});

let browser;
const errors = [];
const spoken = []; // text of every neural voice request, in order
const note = (s) => console.log("PASS " + s);

try {
  await vite.listen();
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ??
      (process.platform === "win32"
        ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
        : "/usr/bin/chromium"),
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: "en-US",
    reducedMotion: "reduce",
  });
  await context.addInitScript(() => {
    localStorage.setItem("helix.ui.language.v1", "en");
    // Tap mode: no microphone is opened by the test.
    localStorage.setItem("helix-ai-speaking-mode", "tap");
    localStorage.setItem("helix-ai-call-intro-seen", "true");
    // Every element that ever played, to count the voices heard at once.
    window.__audio = new Set();
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      window.__audio.add(this);
      return play.apply(this, args);
    };
    window.__heard = () =>
      [...window.__audio].filter((a) => !a.paused && !a.ended && a.src).length;
  });
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/api/tts/synthesize") {
      spoken.push(u.searchParams.get("text"));
      return route.fulfill({ status: 200, contentType: "audio/wav", body: wav });
    }
    if (u.pathname.startsWith("/api/") || u.pathname.startsWith("/hubs/")) {
      return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
    }
    if (u.hostname !== "127.0.0.1" && !["data:", "blob:"].includes(u.protocol)) {
      return route.abort();
    }
    return route.continue();
  });

  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(e.message));
  const url = `http://127.0.0.1:${vite.httpServer.address().port}/__call-audio`;
  const heard = () => page.evaluate(() => window.__heard());
  const settle = (ms = 600) => page.waitForTimeout(ms);
  const waitFor = async (condition, ms = 8000) => {
    const end = Date.now() + ms;
    while (!condition()) {
      assert.ok(Date.now() < end, "timed out waiting for the condition");
      await page.waitForTimeout(25);
    }
  };
  const startFirstTopic = async (mode) => {
    await page.evaluate((m) => (window.__next = m), mode);
    // The first topic card on the lobby.
    await page.locator("main button").filter({ hasText: /./ }).first().waitFor();
    const card = page.getByRole("button", { name: "Start Roleplay", exact: true }).first();
    await card.click();
  };

  /* ---- 1. A conversation that is picked up again stays silent until "Continue" ---------- */
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  await startFirstTopic("resume");
  await page.getByRole("button", { name: "Continue call" }).waitFor();
  await settle();
  assert.deepEqual(spoken, [], "nothing is read when a conversation is resumed");
  assert.equal(await heard(), 0);
  assert.ok(
    await page.getByText("Glad to hear it. What did you do?").first().isVisible(),
    "the last line is on screen at the gate",
  );
  note("a resumed conversation is silent and shows its last line");

  await page.getByRole("button", { name: "Continue call" }).click();
  await settle();
  assert.deepEqual(spoken, [], "Continue does not read the old line by itself");
  assert.equal(await heard(), 0);
  note("Continue does not replay the old line");

  /* ---- 2. A new conversation reads its opening line once ---------------------------------- */
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  spoken.length = 0;
  await startFirstTopic("fresh");
  await waitFor(() => spoken.length > 0);
  assert.deepEqual(spoken, ["Hi there, how was your day today?"]);
  await page.waitForFunction(() => window.__heard() === 1);
  await settle(1200);
  assert.equal(spoken.length, 1, "the opening line is read exactly once");
  assert.equal(await heard(), 1);
  note("a new conversation reads its opening line once");

  /* ---- 3. Switching conversation never leaves two voices -------------------------------- */
  await page.evaluate(() =>
    window.__swap(9, [
      { id: "z1", role: "assistant", content: "Hello, I am a different partner.", createdAt: "" },
    ]),
  );
  for (let i = 0; i < 10; i++) {
    assert.ok((await heard()) <= 1, "never more than one voice at a time");
    await page.waitForTimeout(40);
  }
  assert.equal(await heard(), 0, "the old conversation's voice ended with it");
  await page.getByRole("button", { name: "Start speaking session" }).waitFor();
  assert.equal(spoken.length, 1, "the other conversation did not start talking by itself");
  note("switching conversation ends the voice and starts none on its own");

  /* ---- 4. Leaving a call ends its voice --------------------------------------------------- */
  await page.getByRole("button", { name: "Start speaking session" }).click();
  await page.evaluate(() =>
    window.__swap(10, [
      { id: "y1", role: "assistant", content: "Another one.", createdAt: "" },
    ]),
  );
  await page.getByRole("button", { name: "Start speaking session" }).click();
  await page.waitForFunction(() => window.__heard() === 1);
  await page.evaluate(() => window.__leave());
  await page.waitForFunction(() => window.__heard() === 0);
  note("leaving a call silences it");

  assert.deepEqual(errors, [], "no page errors");
  console.log("ai-call-audio: all checks passed");
} finally {
  await browser?.close();
  await vite.close();
}
