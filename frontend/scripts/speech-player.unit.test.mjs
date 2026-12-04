import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

/* --- Minimal stand-ins for the browser's audio and speech synthesis ---------------------- */

class FakeAudio {
  static instances = [];
  constructor() {
    this.src = "";
    this.paused = true;
    this.ended = false;
    this.volume = 1;
    this.playResult = () => Promise.resolve();
    FakeAudio.instances.push(this);
  }
  removeAttribute(name) {
    if (name === "src") this.src = "";
  }
  load() {}
  pause() {
    this.paused = true;
  }
  play() {
    this.paused = false;
    return this.playResult();
  }
  // What the browser does when the sound begins / finishes.
  begin() {
    this.onplaying?.();
  }
  finish() {
    this.paused = true;
    this.ended = true;
    this.onended?.();
  }
  fail() {
    this.onerror?.();
  }
}

const synth = {
  spoken: [],
  cancels: 0,
  speak(utterance) {
    this.spoken.push(utterance);
  },
  cancel() {
    this.cancels += 1;
  },
  getVoices: () => [],
  addEventListener() {},
  removeEventListener() {},
};

globalThis.Audio = FakeAudio;
globalThis.speechSynthesis = synth;
globalThis.SpeechSynthesisUtterance = class {
  constructor(text) {
    this.text = text;
  }
};

const player = await import("../src/shared/audio/speechPlayer.ts");

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The element that plays the voice (the first one made); the filler gets its own. */
const voice = () => FakeAudio.instances[0];
const filler = () => FakeAudio.instances[1];

beforeEach(() => {
  player.stopAll();
  synth.spoken.length = 0;
  synth.cancels = 0;
});

test("a line is loading, then playing, then idle", () => {
  player.speak({ owner: "a", url: "/x.mp3", text: "Hello", label: "Hello" });
  assert.deepEqual(
    [player.getState().phase, player.getState().owner, player.getState().label],
    ["loading", "a", "Hello"],
  );
  assert.equal(voice().src, "/x.mp3");
  voice().begin();
  assert.equal(player.getState().phase, "playing");
  voice().finish();
  assert.equal(player.getState().phase, "idle");
  assert.equal(player.getState().owner, null);
});

test("a new line ends the old one, whoever asked, and the old one's late events do nothing", () => {
  player.speak({ owner: "call", url: "/one.mp3", text: "One" });
  const staleEnded = voice().onended;
  const staleError = voice().onerror;

  player.speak({ owner: "modal", url: "/two.mp3", text: "Two" });
  assert.equal(player.getState().owner, "modal");
  assert.equal(voice().src, "/two.mp3");

  staleEnded();
  staleError();
  assert.equal(player.getState().owner, "modal", "a late event of the first line is ignored");
  assert.equal(player.getState().phase, "loading");
  assert.equal(synth.spoken.length, 0, "a stale error does not fall back to the browser voice");
});

test("a late end of a cancelled browser utterance cannot reset the line that replaced it", () => {
  player.speak({ owner: "a", text: "First" });
  const first = synth.spoken[0];
  player.speak({ owner: "a", text: "Second" });
  const second = synth.spoken[1];

  second.onstart();
  assert.equal(player.getState().phase, "playing");
  first.onend();
  first.onerror({ error: "interrupted" });
  assert.equal(player.getState().phase, "playing", "the first line's events are stale");
  assert.equal(player.getState().label, "Second");

  second.onend();
  assert.equal(player.getState().phase, "idle");
});

test("stopIfOwner silences only its own voice", () => {
  player.speak({ owner: "call", url: "/one.mp3", text: "One" });
  player.stopIfOwner("someone else");
  assert.equal(player.getState().owner, "call");

  player.stopIfOwner("call");
  assert.equal(player.getState().phase, "idle");
  assert.ok(voice().paused);
});

test("the browser refusing to autoplay is not a failure and does not switch voices", async () => {
  let failures = 0;
  voice().playResult = () =>
    Promise.reject(new DOMException("blocked", "NotAllowedError"));
  player.speak({
    owner: "a",
    url: "/x.mp3",
    text: "Hello",
    onAudioFailed: () => (failures += 1),
  });
  await tick();

  assert.equal(player.getState().phase, "idle");
  assert.deepEqual(player.getState().blocked, { owner: "a", text: "Hello" });
  assert.equal(failures, 0);
  assert.equal(synth.spoken.length, 0);

  // The next line clears the block.
  voice().playResult = () => Promise.resolve();
  player.speak({ owner: "a", url: "/z.mp3", text: "Go" });
  assert.equal(player.getState().blocked, null);
});

test("a block is dropped with its owner", async () => {
  voice().playResult = () =>
    Promise.reject(new DOMException("blocked", "NotAllowedError"));
  player.speak({ owner: "a", url: "/x.mp3", text: "Hello" });
  await tick();
  voice().playResult = () => Promise.resolve();

  player.stopIfOwner("b");
  assert.equal(player.getState().blocked?.owner, "a");
  player.stopIfOwner("a");
  assert.equal(player.getState().blocked, null);
});

test("a failed audio file is reported and the browser voice says the line", () => {
  let failures = 0;
  player.speak({
    owner: "a",
    url: "/x.mp3",
    text: "Hello",
    browserRate: 0.8,
    onAudioFailed: () => (failures += 1),
  });
  voice().fail();

  assert.equal(failures, 1);
  assert.equal(synth.spoken.length, 1);
  assert.equal(synth.spoken[0].text, "Hello");
  assert.equal(synth.spoken[0].rate, 0.8);
  assert.equal(player.getState().owner, "a");
});

test("a failed recording with no text just ends", () => {
  player.speak({ owner: "report", url: "/mine.webm", label: null });
  voice().fail();
  assert.equal(player.getState().phase, "idle");
  assert.equal(synth.spoken.length, 0);
});

test("audio that never starts is given up after the timeout", async () => {
  player.speak({
    owner: "a",
    url: "/slow.mp3",
    text: "Hello",
    startTimeoutMs: 15,
  });
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(synth.spoken.length, 1);
  assert.equal(synth.spoken[0].text, "Hello");
});

test("audio that starts in time is not given up", async () => {
  player.speak({
    owner: "a",
    url: "/ok.mp3",
    text: "Hello",
    startTimeoutMs: 20,
  });
  voice().begin();
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(synth.spoken.length, 0);
  assert.equal(player.getState().phase, "playing");
});

test("a line waits for a filler that is playing, and starts when it ends", () => {
  player.playFiller({ owner: "a", url: "/filler.mp3", volume: 0.9 });
  filler().paused = false; // the filler is audible
  assert.equal(filler().volume, 0.9);

  player.speak({ owner: "a", url: "/reply.mp3", text: "Reply" });
  assert.equal(player.getState().phase, "loading", "the call already shows the partner as speaking");
  assert.notEqual(voice().src, "/reply.mp3", "the reply has not started over the filler");

  filler().finish();
  assert.equal(voice().src, "/reply.mp3");
});

test("a filler that fails does not leave the line waiting forever", () => {
  player.playFiller({ owner: "a", url: "/filler.mp3" });
  filler().paused = false;
  player.speak({ owner: "a", url: "/reply.mp3", text: "Reply" });
  filler().fail();
  assert.equal(voice().src, "/reply.mp3");
});

test("stopping while a line waits for the filler cancels it", () => {
  player.playFiller({ owner: "a", url: "/filler.mp3" });
  filler().paused = false;
  player.speak({ owner: "a", url: "/reply.mp3", text: "Reply" });
  player.stopIfOwner("a");
  filler().finish();
  assert.notEqual(voice().src, "/reply.mp3");
  assert.equal(player.getState().phase, "idle");
});

test("a browser-voice line does not wait for the filler: it cuts it off", () => {
  player.playFiller({ owner: "a", url: "/filler.mp3" });
  filler().paused = false;
  player.speak({ owner: "a", text: "Reply" });
  assert.ok(filler().paused);
  assert.equal(synth.spoken[0].text, "Reply");
});

test("a filler never starts over a voice that is on its way", () => {
  player.playFiller({ owner: "a", url: "/warm-up.mp3" }); // makes sure the filler element exists
  player.stopAll();
  player.speak({ owner: "a", url: "/reply.mp3", text: "Reply" });
  player.playFiller({ owner: "a", url: "/filler.mp3" });
  assert.notEqual(filler().src, "/filler.mp3");
  assert.ok(filler().paused);
});

test("a filler does not change the state of the call", () => {
  player.playFiller({ owner: "a", url: "/filler.mp3" });
  assert.equal(player.getState().phase, "idle");
});

test("stopAll silences every voice and the filler", () => {
  player.playFiller({ owner: "b", url: "/filler.mp3" });
  filler().paused = false;
  player.speak({ owner: "a", text: "Hi" });
  player.stopAll();
  assert.equal(player.getState().phase, "idle");
  assert.ok(filler().paused);
});

test("subscribers hear about changes, and only real ones", () => {
  let calls = 0;
  const unsubscribe = player.subscribe(() => (calls += 1));
  player.speak({ owner: "a", url: "/x.mp3", text: "Hello" });
  const afterSpeak = calls;
  assert.ok(afterSpeak >= 1);
  player.stopAll();
  player.stopAll();
  assert.equal(calls, afterSpeak + 1, "stopping twice reports one change");
  unsubscribe();
  player.speak({ owner: "a", url: "/y.mp3", text: "Hello" });
  assert.equal(calls, afterSpeak + 1);
});
