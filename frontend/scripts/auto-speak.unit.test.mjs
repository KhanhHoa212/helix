import assert from "node:assert/strict";
import test from "node:test";
import {
  NO_SESSION,
  nextAutoSpeak,
} from "../src/features/student/ai-practice/utils/autoSpeak.ts";

const ai = (id, content = `line ${id}`, extra = {}) => ({
  id,
  role: "assistant",
  content,
  ...extra,
});
const user = (id) => ({ id, role: "user", content: `said ${id}` });

/** Feeds the same view of a call to the selector, the way a component re-renders it. */
function view(sessionId, enabled = true) {
  let memory = NO_SESSION;
  return {
    show(turns, nextEnabled = enabled) {
      const step = nextAutoSpeak(memory, sessionId, turns, nextEnabled);
      memory = step.memory;
      return step.speak?.id ?? null;
    },
  };
}

test("the opening line of a call nobody has answered is read once", () => {
  const call = view(1);
  assert.equal(call.show([ai("a1")]), "a1");
  assert.equal(call.show([ai("a1")]), null, "a re-render does not read it again");
});

test("a conversation that is resumed is not read out when it is shown", () => {
  const call = view(7);
  const turns = [ai("a1"), user("u1"), ai("a2")];
  assert.equal(call.show(turns), null);
  assert.equal(call.show(turns), null);
});

test("a reply that arrives in a resumed conversation is read", () => {
  const call = view(7);
  const before = [ai("a1"), user("u1"), ai("a2")];
  call.show(before);
  assert.equal(call.show([...before, user("u2"), ai("a3")]), "a3");
});

test("while reading is off nothing is read and nothing is marked as heard", () => {
  const call = view(1);
  assert.equal(call.show([ai("a1")], false), null);
  assert.equal(call.show([ai("a1")], false), null);
  assert.equal(call.show([ai("a1")], true), "a1", "the call goes live: the opening is read");
});

test("opening a resumed conversation live reads nothing, even once reading is on", () => {
  const call = view(7);
  const turns = [ai("a1"), user("u1"), ai("a2")];
  assert.equal(call.show(turns, false), null);
  assert.equal(call.show(turns, true), null);
});

test("another conversation is judged afresh", () => {
  let memory = NO_SESSION;
  const step = (sessionId, turns) => {
    const next = nextAutoSpeak(memory, sessionId, turns, true);
    memory = next.memory;
    return next.speak?.id ?? null;
  };
  assert.equal(step(1, [ai("a1"), user("u1"), ai("a2")]), null);
  assert.equal(step(2, [ai("b1")]), "b1", "a new call opens with its opening line");
  assert.equal(step(3, [ai("c1"), user("c2"), ai("c3")]), null, "a resumed one stays quiet");
});

test("leaving a call drops the baseline, so opening it again is not mistaken for a reply", () => {
  let memory = NO_SESSION;
  const turns = [ai("a1"), user("u1"), ai("a2")];
  memory = nextAutoSpeak(memory, 7, turns, true).memory;
  memory = nextAutoSpeak(memory, null, [], true).memory;
  assert.equal(memory.sessionId, null);
  assert.equal(nextAutoSpeak(memory, 7, turns, true).speak, null);
});

test("a streamed reply is read once, not again when the saved turn replaces it", () => {
  const call = view(1);
  call.show([ai("a1"), user("u1")]);
  const streamed = [ai("a1"), user("u1"), ai("stream-1", "Nice!", { isProvisional: true })];
  assert.equal(call.show(streamed), "stream-1");
  const saved = [ai("a1"), user("u1"), ai("saved-9", "Nice!", { streamedFrom: "stream-1" })];
  assert.equal(call.show(saved), null);
  assert.equal(call.show(saved), null);
});

test("a reply that is still pending, or empty, is not read yet", () => {
  const call = view(1);
  call.show([ai("a1"), user("u1")]);
  assert.equal(call.show([ai("a1"), user("u1"), ai("a2", "Hi", { isPending: true })]), null);
  assert.equal(call.show([ai("a1"), user("u1"), ai("a2", "")]), null);
  assert.equal(call.show([ai("a1"), user("u1"), ai("a2", "Hi")]), "a2");
});

test("only the latest turn can be read, and only if it is the partner's", () => {
  const call = view(1);
  call.show([ai("a1"), user("u1")]);
  assert.equal(call.show([ai("a1"), user("u1"), user("u2")]), null);
});

test("no session means nothing to read", () => {
  const step = nextAutoSpeak(NO_SESSION, null, [ai("a1")], true);
  assert.equal(step.speak, null);
  assert.equal(step.memory.sessionId, null);
});
