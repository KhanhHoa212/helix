import assert from "node:assert/strict";
import test from "node:test";
import {
  changeFullscreen,
  isFullscreenActive,
  isFullscreenSupported,
  subscribeFullscreen,
} from "../src/shared/utils/fullscreen.ts";

function host() {
  return Object.assign(new EventTarget(), {
    documentElement: {},
    fullscreenEnabled: false,
    fullscreenElement: null,
    webkitFullscreenElement: null,
  });
}

function standardHost() {
  const doc = host();
  doc.fullscreenEnabled = true;
  doc.documentElement.requestFullscreen = async function () {
    doc.fullscreenElement = this;
    doc.dispatchEvent(new Event("fullscreenchange"));
  };
  doc.exitFullscreen = async function () {
    this.fullscreenElement = null;
    this.dispatchEvent(new Event("fullscreenchange"));
  };
  return doc;
}

test("SSR and unsupported documents do not advertise fullscreen", () => {
  assert.equal(isFullscreenSupported(null), false);
  assert.equal(isFullscreenActive(null), false);
  assert.equal(isFullscreenSupported(host()), false);
});

test("A policy-disabled document is unsupported even when methods exist", () => {
  const doc = standardHost();
  doc.fullscreenEnabled = false;
  assert.equal(isFullscreenSupported(doc), false);
});

test("Fullscreen requires a complete matching enter and exit API", () => {
  const doc = standardHost();
  delete doc.exitFullscreen;
  doc.webkitExitFullscreen = () => {};
  assert.equal(isFullscreenSupported(doc), false);
});

test("Enter and exit target the complete document and preserve method receivers", async () => {
  const doc = standardHost();
  await changeFullscreen(doc);
  assert.equal(doc.fullscreenElement, doc.documentElement);
  assert.equal(isFullscreenActive(doc), true);
  await changeFullscreen(doc);
  assert.equal(isFullscreenActive(doc), false);
});

test("The request is made synchronously within the user's action", async () => {
  const doc = standardHost();
  let called = false;
  const enter = doc.documentElement.requestFullscreen;
  doc.documentElement.requestFullscreen = function () {
    called = true;
    return enter.call(this);
  };
  const operation = changeFullscreen(doc);
  assert.equal(called, true);
  await operation;
});

test("A rejected request is reported and leaves the real state unchanged", async () => {
  const doc = standardHost();
  const denial = new Error("Permission denied");
  doc.documentElement.requestFullscreen = () => Promise.reject(denial);
  await assert.rejects(changeFullscreen(doc), denial);
  assert.equal(isFullscreenActive(doc), false);
  // A later retry is still possible.
  doc.documentElement.requestFullscreen = async function () {
    doc.fullscreenElement = this;
    doc.dispatchEvent(new Event("fullscreenchange"));
  };
  await changeFullscreen(doc);
  assert.equal(isFullscreenActive(doc), true);
});

test("A synchronous browser failure is propagated", async () => {
  const doc = standardHost();
  doc.documentElement.requestFullscreen = () => {
    throw new Error("Inactive window");
  };
  await assert.rejects(changeFullscreen(doc), /Inactive window/);
});

test("WebKit methods returning void stay pending until the state changes", async () => {
  const doc = host();
  doc.webkitFullscreenEnabled = true;
  doc.documentElement.webkitRequestFullscreen = () => {};
  doc.webkitExitFullscreen = () => {};
  let resolved = false;
  const operation = changeFullscreen(doc).then(() => {
    resolved = true;
  });
  await Promise.resolve();
  assert.equal(resolved, false);
  doc.webkitFullscreenElement = doc.documentElement;
  doc.dispatchEvent(new Event("webkitfullscreenchange"));
  await operation;
  assert.equal(resolved, true);
});

test("A disabled standard API does not override an available WebKit API", async () => {
  const doc = standardHost();
  doc.fullscreenEnabled = false;
  doc.webkitFullscreenEnabled = true;
  doc.documentElement.requestFullscreen = () => {
    throw new Error("Wrong API");
  };
  doc.documentElement.webkitRequestFullscreen = function () {
    doc.webkitFullscreenElement = this;
    doc.dispatchEvent(new Event("webkitfullscreenchange"));
  };
  doc.webkitExitFullscreen = function () {
    this.webkitFullscreenElement = null;
    this.dispatchEvent(new Event("webkitfullscreenchange"));
  };
  await changeFullscreen(doc);
  assert.equal(isFullscreenActive(doc), true);
  // Even if standard support becomes available, WebKit owns this active element.
  doc.fullscreenEnabled = true;
  await changeFullscreen(doc);
  assert.equal(isFullscreenActive(doc), false);
});

test("A browser error event rejects a void-returning request", async () => {
  const doc = standardHost();
  doc.documentElement.requestFullscreen = () => {
    doc.dispatchEvent(new Event("fullscreenerror"));
  };
  await assert.rejects(changeFullscreen(doc), /refused/);
});

test("A browser that silently ignores fullscreen cannot leave it pending forever", async () => {
  const doc = standardHost();
  doc.documentElement.requestFullscreen = () => {};
  await assert.rejects(changeFullscreen(doc, 5), /did not finish/);
  assert.equal(isFullscreenActive(doc), false);
});

test("Unsupported transitions fail without pretending that fullscreen changed", async () => {
  const doc = host();
  await assert.rejects(changeFullscreen(doc), /unavailable/);
  assert.equal(isFullscreenActive(doc), false);
});

test("An active fullscreen can still be exited after entry becomes disallowed", async () => {
  const doc = standardHost();
  await changeFullscreen(doc);
  doc.fullscreenEnabled = false;
  assert.equal(isFullscreenSupported(doc), true);
  await changeFullscreen(doc);
  assert.equal(isFullscreenActive(doc), false);
});

test("External exits such as Escape notify subscribers and cleanup removes listeners", async () => {
  const doc = standardHost();
  const observed = [];
  const unsubscribe = subscribeFullscreen(doc, () =>
    observed.push(isFullscreenActive(doc)),
  );
  await changeFullscreen(doc);
  doc.fullscreenElement = null;
  doc.dispatchEvent(new Event("fullscreenchange"));
  assert.deepEqual(observed, [true, false]);
  unsubscribe();
  doc.dispatchEvent(new Event("fullscreenchange"));
  doc.dispatchEvent(new Event("webkitfullscreenchange"));
  assert.deepEqual(observed, [true, false]);
});
