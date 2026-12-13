// How a listening answer counts, kind by kind, as the server grades it (ListeningGrading).
// listeningAnswers.ts imports other modules without file extensions, so Vite loads it.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

let vite;
let answers;

before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    cacheDir: "artifacts/listening-answers-unit/.vite",
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
    logLevel: "silent",
  });
  answers = await vite.ssrLoadModule(
    "/src/features/student/ai-practice/components/listening/listeningAnswers.ts",
  );
});
after(async () => vite?.close());

const choice = {
  kind: "multiple_choice",
  options: ["A", "B", "C", "D"],
  correctIndex: 2,
};
const word = {
  kind: "word_choice",
  options: ["live", "leave", "leaf", "lived"],
  correctIndex: 1,
};
const trueFalse = {
  kind: "true_false",
  options: ["True", "False"],
  correctIndex: 1,
};
const gap = {
  kind: "gap_fill",
  options: [],
  correctIndex: -1,
  answers: ["Egyptians", "dream"],
};
const dictation = {
  kind: "dictation",
  options: [],
  correctIndex: -1,
  answers: ["We still do not have any definite answers."],
};
const order = {
  kind: "order",
  options: ["Second said", "Third said", "First said"],
  correctIndex: -1,
  correctOrder: [2, 0, 1],
};

test("every kind but an older true/false question has a second try", () => {
  for (const q of [choice, word, gap, dictation, order])
    assert.equal(answers.hasSecondTry(q), true, q.kind);
  assert.equal(answers.hasSecondTry(trueFalse), false);
});

test("choices: a wrong first answer waits for a second try", () => {
  for (const q of [choice, word]) {
    const right = q.correctIndex;
    const wrong = (right + 1) % 4;
    assert.equal(answers.isRevealed(q, undefined), false);
    assert.equal(answers.isRevealed(q, { first: wrong }), false);
    assert.equal(answers.isRevealed(q, { first: wrong, second: right }), true);
    assert.equal(
      answers.rightInTheEnd(q, { first: wrong, second: right }),
      true,
    );
    assert.equal(
      answers.firstTryRight(q, { first: wrong, second: right }),
      false,
    );
    assert.equal(
      answers.rightInTheEnd(q, { first: wrong, second: (right + 2) % 4 }),
      false,
    );
  }
});

test("an older true/false question: a wrong first answer ends it as missed", () => {
  assert.equal(answers.isRevealed(trueFalse, { first: 0 }), true);
  assert.equal(answers.rightInTheEnd(trueFalse, { first: 0 }), false);
  assert.equal(
    answers.rightInTheEnd(trueFalse, { first: 0, second: 1 }),
    false,
  );
});

test("gap fill is graded on the words, one per gap", () => {
  assert.equal(answers.isCorrect(gap, [" egyptians ", "Dream"]), true);
  assert.equal(answers.isCorrect(gap, ["Egyptians", "drum"]), false);
  assert.equal(answers.isCorrect(gap, ["Egyptians"]), false);
  assert.equal(answers.canCheck(gap, ["Egyptians", ""]), false);
  assert.equal(answers.canCheck(gap, ["Egyptians", "drum"]), true);
  assert.equal(
    answers.rightInTheEnd(gap, {
      first: ["Egyptians", "drum"],
      second: ["Egyptians", "dream"],
    }),
    true,
  );
});

test("dictation allows one mistake in six words", () => {
  assert.equal(
    answers.isCorrect(dictation, ["we still don't have the definite answers"]),
    true,
  );
  assert.equal(
    answers.isCorrect(dictation, ["we still have any definite answers"]),
    false,
  );
  assert.equal(answers.canCheck(dictation, ["   "]), false);
  assert.equal(answers.dictationWordCount(dictation), 8);
});

test("order is right only in the spoken order, and must use every statement once", () => {
  assert.equal(answers.isCorrect(order, [2, 0, 1]), true);
  assert.equal(answers.isCorrect(order, [0, 1, 2]), false);
  assert.equal(answers.canCheck(order, [2, 0]), false);
  assert.equal(answers.canCheck(order, [2, 2, 1]), false);
  assert.equal(answers.canCheck(order, [1, 2, 0]), true);
});

test("the same answer sent again is not a second try", () => {
  assert.equal(answers.sameResponse(["drum"], ["Drum."]), true);
  assert.equal(answers.sameResponse([0, 1, 2], [0, 1, 2]), true);
  assert.equal(answers.sameResponse(1, 1), true);
  assert.equal(answers.sameResponse(["drum"], ["dram"]), false);
  // Right words sent twice after a wrong first try still count only once: the second must differ.
  assert.equal(
    answers.rightInTheEnd(gap, { first: ["x", "y"], second: ["x", "y"] }),
    false,
  );
});

test("each try goes to the server in the shape its kind takes", () => {
  assert.deepEqual(answers.toResponseInput(choice, 2), { choice: 2 });
  assert.deepEqual(answers.toResponseInput(order, [2, 0, 1]), {
    order: [2, 0, 1],
  });
  assert.deepEqual(answers.toResponseInput(gap, [" Egyptians ", "dream"]), {
    texts: ["Egyptians", "dream"],
  });
  assert.deepEqual(answers.toResponseInput(dictation, ["We still…"]), {
    texts: ["We still…"],
  });
});

test("the last-try label is the wording, or the sentence for the kinds about words, as the server builds it", () => {
  const evidenceText = "We still do not have any definite answers.";
  assert.equal(
    answers.previousLabel({
      kind: "multiple_choice",
      question: "Why?",
      evidenceText,
    }),
    "Why?",
  );
  assert.equal(
    answers.previousLabel({
      kind: "gap_fill",
      question: "Type the missing word you heard.",
      evidenceText,
    }),
    `Missing words in "${evidenceText}"`,
  );
  assert.equal(
    answers.previousLabel({ kind: "word_choice", question: "", evidenceText }),
    `Which word was said in "${evidenceText}"`,
  );
  assert.equal(
    answers.previousLabel({ kind: "dictation", question: "", evidenceText }),
    `Dictation of "${evidenceText}"`,
  );
  assert.equal(
    answers.previousLabel({ kind: "order", question: "", evidenceText }),
    `Order of "${evidenceText}"`,
  );
  // Long evidence is clipped so the label stays under what the server reads.
  assert.ok(
    answers.previousLabel({
      kind: "order",
      question: "",
      evidenceText: "a".repeat(600),
    }).length <= 300,
  );
});

test("the intro names the kinds a quiz mixes", () => {
  assert.equal(answers.kindsLine([choice, choice]), null);
  assert.equal(
    answers.kindsLine([choice, gap, order]),
    "This quiz mixes questions: choose the answer, type the missing words and put ideas in order.",
  );
});
