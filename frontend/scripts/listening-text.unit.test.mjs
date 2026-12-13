// How typed listening answers are compared with the transcript. The server runs the same rules
// (ListeningTextAnswers.cs, tested in ListeningTextAnswersTests.cs with these cases): keep the two in step.
import assert from "node:assert/strict";
import test from "node:test";
import {
  allowedDictationMistakes,
  dictationMatches,
  dictationMistakes,
  gapMatches,
  markHeardWords,
  spokenWords,
  textTokens,
} from "../src/features/student/ai-practice/components/listening/listeningText.ts";

test("tokens ignore what you cannot hear", () => {
  for (const [written, same] of [
    ["Don't", "do not"],
    ["It’s", "it is"],
    ["can't", "can not"],
    ["We'll", "we will"],
    ["dont", "do not"], // typed without the apostrophe
    ["youre", "you are"],
    ["its", "it's"], // the same sounds
    ["thirteen", "13"],
    ["1,000", "thousand"],
    ["Hello, WORLD!", "hello world"],
  ]) {
    assert.deepEqual(textTokens(written), textTokens(same), written);
  }
});

test("a gap forgives spelling slips but not what you hear", () => {
  for (const [expected, typed, right] of [
    ["remember", "remeber", true], // one slipped letter in a long word
    ["colour", "color", true],
    ["thirteen", "13", true],
    ["thirteen", "thirty", false], // telling these apart is the listening
    ["live", "life", false], // short words must be exact
    ["answers", "answer", false], // a final s or d changes the word
    ["close", "closed", false],
    ["1000", "100", false],
    ["dream", "dream book", false],
    ["dream", "", false],
  ]) {
    assert.equal(gapMatches(expected, typed), right, `${expected} / ${typed}`);
  }
});

test("a dictation allows one wrong, missing or extra word in six", () => {
  const sentence = "We still do not have any definite answers."; // 8 words

  assert.equal(allowedDictationMistakes(8), 1);
  assert.equal(
    dictationMatches(sentence, "We still don't have any definite answers"),
    true,
  );
  assert.equal(
    dictationMatches(sentence, "we still do not have the definite answers"),
    true,
  );
  assert.equal(
    dictationMistakes(sentence, "we still have any definite answers"),
    2,
  );
  assert.equal(
    dictationMatches(sentence, "we still have any definite answers"),
    false,
  );
  assert.equal(dictationMatches(sentence, ""), false);
  // Fewer than six words: every word must be right.
  assert.equal(
    dictationMatches("I like green tea.", "I like green team"),
    false,
  );
});

test("words keep where they are, so a gap can be cut out of the sentence", () => {
  const words = spokenWords("I don't know, 1,000 times!");

  assert.deepEqual(
    words.map((w) => w.text),
    ["I", "don't", "know", "1,000", "times"],
  );
  assert.deepEqual(words[1].tokens, ["do", "not"]);
  assert.deepEqual(words[3].tokens, ["1000"]);
  assert.equal(words[3].index, 14);
});

test("dictation feedback marks the words the typing missed", () => {
  const marked = markHeardWords(
    "We still don't have any definite answers.",
    "we still do not have definite answer",
  );

  assert.deepEqual(
    marked.filter((w) => !w.heard).map((w) => w.text),
    ["any", "answers"],
  );
  // A contraction is heard only when both its parts are.
  assert.deepEqual(
    markHeardWords("I don't know.", "I do know")
      .filter((w) => !w.heard)
      .map((w) => w.text),
    ["don't"],
  );
  // A word said twice: what was typed is the first one, and the rest of the sentence is what was not typed.
  assert.deepEqual(
    markHeardWords(
      "How are you? Yeah, I'm very well as well, thank you.",
      "how are you yeah i'm very well",
    )
      .filter((w) => !w.heard)
      .map((w) => w.text),
    ["as", "well", "thank", "you"],
  );
});
