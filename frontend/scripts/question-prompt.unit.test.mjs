import test from "node:test";
import assert from "node:assert/strict";
import { stripLeadingQuestionNumber } from "../src/features/assessments/utils/questionPrompt.ts";

test("drops the numbering an imported question carries", () => {
  assert.equal(
    stripLeadingQuestionNumber("8.What do you usually do ____ the weekend?"),
    "What do you usually do ____ the weekend?",
  );
  assert.equal(
    stripLeadingQuestionNumber("Question 31. What unexpected benefit did they gain?"),
    "What unexpected benefit did they gain?",
  );
  assert.equal(stripLeadingQuestionNumber("12) Which word fits?"), "Which word fits?");
});

test("leaves text that only looks like numbering", () => {
  for (const text of [
    "3.14 is the value of pi. True or false?",
    "1:30 is half past one. Which word fits?",
    "10 apples are on the table. How many?",
    "2 + 2 = ?",
    "What do you usually do ____ the weekend?",
    "7.",
  ]) {
    assert.equal(stripLeadingQuestionNumber(text), text);
  }
});
