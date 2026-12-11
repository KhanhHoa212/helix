// Dictation mode of listening: the hint and the score shown in the browser. The grade that is saved is the server's
// (ListeningDictation.cs, tested in ListeningDictationTests.cs).
// listeningDictation.ts imports other modules without file extensions, so Vite loads it.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

let vite;
let dictationCategory;
let dictationHint;
let wordShare;

before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    cacheDir: "artifacts/listening-dictation-unit/.vite",
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
    logLevel: "silent",
  });
  ({ dictationCategory, dictationHint, wordShare } = await vite.ssrLoadModule(
    "/src/features/student/ai-practice/components/listening/listeningDictation.ts",
  ));
});

after(async () => {
  await vite?.close();
});

test("the hint shows only the first letter of each word, keeping its length and the punctuation", () => {
  assert.equal(
    dictationHint("Dolphins sleep with one eye open."),
    "D_______ s____ w___ o__ e__ o___.",
  );
  assert.equal(dictationHint("I don't know, Neil!"), "I d__'_ k___, N___!");
  assert.equal(dictationHint("It's 1,000 metres"), "I_'_ 1,___ m_____");
});

test("the score is a whole percentage of the words, never a division by zero", () => {
  assert.equal(wordShare(45, 50), 90);
  assert.equal(wordShare(2, 3), 67);
  assert.equal(wordShare(0, 0), 0);
});

test("every kind of mistake the server can send has a label and a tip", () => {
  for (const status of [
    "ending",
    "function_word",
    "number",
    "spelling",
    "missed",
    "wrong_word",
    "extra",
  ]) {
    const category = dictationCategory(status);
    assert.ok(category.label.length > 0, status);
    assert.ok(category.tip.length > 0, status);
  }
  assert.equal(dictationCategory("something_new").label, "something_new");
});
