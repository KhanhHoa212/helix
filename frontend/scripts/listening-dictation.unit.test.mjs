// Dictation mode of listening: the hint and the score shown in the browser. The grade that is saved is the server's
// (ListeningDictation.cs, tested in ListeningDictationTests.cs).
// listeningDictation.ts imports other modules without file extensions, so Vite loads it.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

let vite;
let dictationCategory;
let wordShare;
let dictationSolved;
let revealAfterTry;
let sentenceParts;

before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    cacheDir: "artifacts/listening-dictation-unit/.vite",
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
    logLevel: "silent",
  });
  ({
    dictationCategory,
    wordShare,
    dictationSolved,
    revealAfterTry,
    sentenceParts,
  } = await vite.ssrLoadModule(
    "/src/features/student/ai-practice/components/listening/listeningDictation.ts",
  ));
});

after(async () => {
  await vite?.close();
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

test("a sentence is solved only when every word is typed and spelled right", () => {
  const text = "I don't like the 15 big dolphins.";
  assert.equal(
    dictationSolved(text, "i do not like the fifteen big dolphins"),
    true,
  );
  assert.equal(
    dictationSolved(text, "I don't like the 15 big dolphin."),
    false,
  );
  assert.equal(
    dictationSolved(text, "I don't like the 15 big dolpins."),
    false,
  );
  assert.equal(
    dictationSolved(text, "I don't like the 15 big dolphins today."),
    false,
  );
  assert.equal(dictationSolved(text, ""), false);
});

test("a wrong try shows the words heard and marks the first word to fix; a new word only once the ones before are right", () => {
  const text = "Dolphins sleep with one eye open.";
  // Heard: Dolphins (0), one (3), open (5). The first word not right, sleep (1), is given.
  assert.deepEqual(revealAfterTry(text, "dolphins one open", []), {
    shown: [0, 1, 3, 5],
    hint: 1,
  });
  // "sleep" still not typed: it stays the word to fix, and no new word shows.
  assert.deepEqual(revealAfterTry(text, "dolphins one open", [0, 1, 3, 5]), {
    shown: [0, 1, 3, 5],
    hint: 1,
  });
  // "sleep" typed right: the next word to fix, "with" (2), shows. Words shown before stay shown.
  assert.deepEqual(revealAfterTry(text, "dolphins sleep", [0, 1, 3, 5]), {
    shown: [0, 1, 2, 3, 5],
    hint: 2,
  });
  // A student who types the sentence up to the hint each time gets one more word a try, to the end.
  const words = ["Dolphins", "sleep", "with", "one", "eye", "open"];
  let shown = [];
  let hint = -1;
  for (let tries = 0; tries < 6; tries++)
    ({ shown, hint } = revealAfterTry(
      text,
      words.slice(0, hint + 1).join(" "),
      shown,
    ));
  assert.deepEqual(shown, [0, 1, 2, 3, 4, 5]);
  assert.equal(revealAfterTry(text, words.join(" ") + " too", shown).hint, -1);
});

test("a word shown before but left out of this try is the word to fix, not the next hidden one", () => {
  // The student had typed "want it to go" once, then dropped "it": "it" is marked, "well" stays hidden.
  const text = "You really want it to go well.";
  const shown = [0, 1, 2, 3, 4, 5];
  assert.deepEqual(revealAfterTry(text, "you really want to go", shown), {
    shown,
    hint: 3,
  });
  assert.deepEqual(revealAfterTry(text, "you really want to", []), {
    shown: [0, 1, 2, 3, 4],
    hint: 3,
  });
});

test("a word with a spelling slip is shown and marked as the word to fix", () => {
  const text = "So it's that feeling of being worried that it won't go well?";
  const typed = "so it's that felling of being worried that it won't go well";
  const all = [...Array(12).keys()];
  // Every word is heard ("felling" is a slip of "feeling"), so all are shown; "feeling" (3) is the one to fix.
  assert.deepEqual(revealAfterTry(text, typed, []), { shown: all, hint: 3 });
  assert.equal(dictationSolved(text, typed), false);
  assert.equal(
    revealAfterTry(text, typed.replace("felling", "feeling"), all).hint,
    -1,
  );
});

test("hidden words are blanks as long as the word, punctuation kept", () => {
  const text = "Dolphins can't sleep, really.";
  const draw = (parts) => parts.map((p) => p.text).join("");
  assert.equal(
    draw(sentenceParts(text, [0, 3])),
    "Dolphins ___'_ _____, really.",
  );
  assert.deepEqual(
    sentenceParts(text, [0])
      .filter((p) => p.hidden)
      .map((p) => p.word),
    [1, 2, 3],
  );
});
