// The live script under a listening video: what is shown, what stays hidden until its question is answered.
import assert from "node:assert/strict";
import test from "node:test";
import {
  activeRowKey,
  buildScriptRows,
  formatClock,
  maskSentence,
  questionIndexOf,
} from "../src/features/student/ai-practice/components/listening/listeningScript.ts";

const sentences = [
  {
    id: "s1",
    text: "Kings recorded their dreams on wax tablets.",
    startSeconds: 0,
    endSeconds: 5,
  },
  {
    id: "s2",
    text: "Egyptians wrote a dream book.",
    startSeconds: 5,
    endSeconds: 9,
  },
  {
    id: "s3",
    text: "We still have no definite answers.",
    startSeconds: 9,
    endSeconds: 14,
  },
  {
    id: "s4",
    text: "Freud said dreams fulfil hidden wishes.",
    startSeconds: 14,
    endSeconds: 20,
  },
  {
    id: "s5",
    text: "Others think dreams help memory.",
    startSeconds: 20,
    endSeconds: 26,
  },
];

// Q1 is answered by s2 and s3 (two sentences), Q2 by s5.
const questions = [
  { startSeconds: 5, endSeconds: 14 },
  { startSeconds: 20, endSeconds: 26 },
];

test("a sentence belongs to the question whose evidence it starts in", () => {
  assert.equal(questionIndexOf(sentences[0], questions), -1);
  assert.equal(questionIndexOf(sentences[1], questions), 0);
  assert.equal(questionIndexOf(sentences[2], questions), 0);
  assert.equal(questionIndexOf(sentences[3], questions), -1);
  assert.equal(questionIndexOf(sentences[4], questions), 1);
});

test("only what the video has reached is shown", () => {
  const rows = buildScriptRows(sentences, questions, () => false, 10);
  assert.deepEqual(
    rows.map((r) => r.key),
    ["s1", "s2", "s3"],
  );
});

test("a sentence that starts exactly where the video paused is not shown before it is heard", () => {
  // Q1's answer ends at 14 s, where s4 begins.
  const rows = buildScriptRows(sentences, questions, () => false, 14);
  assert.deepEqual(
    rows.map((r) => r.key),
    ["s1", "s2", "s3"],
  );
  assert.deepEqual(
    buildScriptRows(sentences, questions, () => false, 14.2).map((r) => r.key),
    ["s1", "s2", "s3", "s4"],
  );
});

test("each answer sentence of an unanswered question is a masked line of its own, with its time and none of its words", () => {
  const rows = buildScriptRows(sentences, questions, (qi) => qi === 0, 10);
  // Same rows (and keys) as when the question is answered: the lines only fill in.
  assert.deepEqual(
    rows.map((r) => r.key),
    ["s1", "s2", "s3"],
  );
  const [, s2, s3] = rows;
  assert.equal(s2.kind, "hidden");
  assert.equal(s2.questionIndex, 0);
  assert.equal(s2.startSeconds, 5);
  assert.equal(s3.kind, "hidden");
  assert.equal(s3.startSeconds, 9);
  const json = JSON.stringify(rows);
  assert.ok(!json.includes("Egyptians"));
  assert.ok(!json.includes("definite"));
});

test("a mask has as many words as the sentence, made only of bullets", () => {
  const mask = maskSentence(5, 50);
  assert.equal(mask.split(" ").length, 5);
  assert.match(mask, /^[• ]+$/);
  assert.equal(maskSentence(5, 50), mask); // the same every time
  assert.ok(mask.split(" ").every((w) => w.length >= 3 && w.length <= 7));
  assert.equal(maskSentence(0, 1), "");
  const rows = buildScriptRows(sentences, questions, (qi) => qi === 0, 10);
  // "Egyptians wrote a dream book." has 5 words.
  assert.equal(rows[1].mask.split(" ").length, 5);
});

test("answering a question gives its sentences back as readable lines marked with the question", () => {
  const rows = buildScriptRows(sentences, questions, () => false, 10);
  const s2 = rows.find((r) => r.key === "s2");
  assert.equal(s2.kind, "line");
  assert.equal(s2.questionIndex, 0);
  assert.equal(rows.find((r) => r.key === "s1").questionIndex, undefined);
});

test("a later question stays hidden while an earlier one is open", () => {
  const rows = buildScriptRows(sentences, questions, (qi) => qi === 1, 26);
  assert.deepEqual(
    rows.map((r) => r.key),
    ["s1", "s2", "s3", "s4", "s5"],
  );
  assert.deepEqual(
    rows.map((r) => r.kind),
    ["line", "line", "line", "line", "hidden"],
  );
});

test("the active row is the last one that has started", () => {
  const rows = buildScriptRows(sentences, questions, (qi) => qi === 0, 26);
  assert.equal(activeRowKey(rows, 2), "s1");
  assert.equal(activeRowKey(rows, 6), "s2");
  assert.equal(activeRowKey(rows, 10), "s3");
  assert.equal(activeRowKey(rows, 15), "s4");
  assert.equal(activeRowKey([], 3), undefined);
});

test("times read as m:ss", () => {
  assert.equal(formatClock(0), "0:00");
  assert.equal(formatClock(75.9), "1:15");
  assert.equal(formatClock(-3), "0:00");
  assert.equal(formatClock(Number.NaN), "0:00");
});
