// The standalone maintenance page must be self-contained and must never redirect off-site.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html = readFileSync(
  new URL("../public/maintenance.html", import.meta.url),
  "utf8",
);

const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
assert.equal(scripts.length, 1, "exactly one inline script");

const context = vm.createContext({});
vm.runInContext(scripts[0][1], context);
const {
  safeReturnPath,
  initialLanguage,
  themeFor,
  takeReturnPath,
  readEndsAt,
  formatCountdown,
  isPreview,
  formatEta,
} = context;

test("safeReturnPath keeps same-origin absolute paths", () => {
  assert.equal(
    safeReturnPath("/coordinator/classes?tab=1#top"),
    "/coordinator/classes?tab=1#top",
  );
});

test("safeReturnPath falls back to / for empty values", () => {
  assert.equal(safeReturnPath(null), "/");
  assert.equal(safeReturnPath(undefined), "/");
  assert.equal(safeReturnPath(""), "/");
});

test("safeReturnPath rejects off-site and non-path values", () => {
  for (const raw of [
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
    "javascript:alert(1)",
    "coordinator",
    "/\t/evil.example",
    "/\n/evil.example",
    "/\r/evil.example",
    "/ok\u0000",
  ]) {
    assert.equal(safeReturnPath(raw), "/", raw);
  }
});

test("safeReturnPath refuses a loop back to the maintenance page", () => {
  for (const raw of [
    "/maintenance",
    "/maintenance?from=/x",
    "/Maintenance",
    "/maintenance/",
    "/maintenance.html#a",
    "/maintenance.html?from=/x",
  ]) {
    assert.equal(safeReturnPath(raw), "/", raw);
  }
  assert.equal(safeReturnPath("/maintenance-reports"), "/maintenance-reports");
});

test("initialLanguage prefers a valid saved value, else Vietnamese", () => {
  assert.equal(initialLanguage("en"), "en");
  assert.equal(initialLanguage("vi"), "vi");
  assert.equal(initialLanguage(null), "vi");
  assert.equal(initialLanguage("fr"), "vi");
});

test("themeFor resolves the saved theme or the OS preference", () => {
  assert.equal(themeFor("paper", false), "paper");
  assert.equal(themeFor("lagoon", false), "lagoon");
  assert.equal(themeFor("graphite", false), "lagoon");
  assert.equal(themeFor(null, true), "dusk");
  assert.equal(themeFor("weird", false), "light");
});

test("page ships both languages and starts in Vietnamese", () => {
  assert.match(html, /^<!doctype html>\s*<html lang="vi"/i);
  assert.match(html, /lang="vi"/);
  assert.match(html, /lang="en"/);
});

test("safeReturnPath refuses overlong paths", () => {
  assert.equal(safeReturnPath("/" + "a".repeat(2000)), "/");
  assert.equal(safeReturnPath("/" + "a".repeat(1999)).length, 2000);
});

test("page is self-contained and has one details placeholder", () => {
  const token = "<!--helix:maintenance-details-->";
  assert.equal(html.split(token).length - 1, 1);
  assert.doesNotMatch(html, /<link\b/i);
  assert.doesNotMatch(html, /\bsrc=/i);
  assert.doesNotMatch(html, /@import/i);
});

const KEY = "helix.maintenance.returnTo";
const storageHolding = (value) => {
  const data = new Map([[KEY, value]]);
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    removeItem: (k) => data.delete(k),
    has: (k) => data.has(k),
  };
};

test("takeReturnPath returns a stored safe path and removes the key", () => {
  const storage = storageHolding("/coordinator/classes?tab=students");
  assert.equal(takeReturnPath(storage), "/coordinator/classes?tab=students");
  assert.equal(storage.has(KEY), false);
});

test("takeReturnPath rejects an off-site value but still removes it", () => {
  const storage = storageHolding("//evil.example");
  assert.equal(takeReturnPath(storage), "/");
  assert.equal(storage.has(KEY), false);
});

test("takeReturnPath falls back to / without storage or when it throws", () => {
  assert.equal(takeReturnPath(null), "/");
  assert.equal(
    takeReturnPath({
      getItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {},
    }),
    "/",
  );
});

test("readEndsAt parses an ISO instant and rejects anything else", () => {
  assert.equal(readEndsAt("2026-12-31T03:00:00Z"), Date.UTC(2026, 11, 31, 3));
  for (const raw of ["nonsense", "", null, undefined]) {
    assert.equal(readEndsAt(raw), null, String(raw));
  }
});

test("formatCountdown shows HH:MM:SS, rounding seconds up", () => {
  assert.equal(formatCountdown(80 * 60000 + 35000, "vi"), "01:20:35");
  assert.equal(formatCountdown(999, "en"), "00:00:01");
});

test("formatCountdown prefixes whole days in both languages", () => {
  const ms = 2 * 86400000 + 3 * 3600000 + 4 * 60000 + 5000;
  assert.equal(formatCountdown(ms, "vi"), "2 ngày 03:04:05");
  assert.equal(formatCountdown(ms, "en"), "2 d 03:04:05");
});

test("formatCountdown shows the time-is-up line at or after the end", () => {
  assert.equal(formatCountdown(0, "vi"), "Sắp xong rồi, trang sẽ tự mở lại.");
  assert.equal(
    formatCountdown(-5000, "en"),
    "Almost done. This page will reload by itself.",
  );
});

test("page respects reduced motion and polls silently without a button", () => {
  assert.match(html, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(html, /id="recheck"/);
  assert.match(html, /\/api\/system\/maintenance/);
});

test("an Admin note replaces the default body", () => {
  assert.match(html, /\.card:has\(\.maintenance-note\) \.default-body/);
  assert.match(html, /\.has-note \.default-body/);
  assert.doesNotMatch(html, /innerHTML/);
});

test("decorative SVGs are hidden from assistive technology", () => {
  const svgs = [...html.matchAll(/<svg\b[^>]*>/g)].map((m) => m[0]);
  assert.ok(svgs.length >= 2);
  for (const tag of svgs) {
    assert.match(tag, /aria-hidden="true"/);
    assert.match(tag, /focusable="false"/);
  }
});

test("page has no CR bytes", () => {
  assert.equal(html.includes("\r"), false);
});

test("isPreview is true only for preview=1", () => {
  assert.equal(isPreview("?preview=1"), true);
  assert.equal(isPreview("?a=b&preview=1"), true);
  assert.equal(isPreview(""), false);
  assert.equal(isPreview("?preview=0"), false);
  assert.equal(isPreview("?preview=10"), false);
});

test("formatEta writes the Vietnam time sentence in both languages", () => {
  assert.equal(
    formatEta("2026-12-13T14:55:00Z", "vi"),
    "Dự kiến hoạt động lại lúc 21:55, 13/12/2026 (giờ Việt Nam).",
  );
  assert.equal(
    formatEta("2026-12-13T14:55:00Z", "en"),
    "Expected back at 21:55, 13/12/2026 (Vietnam time).",
  );
  assert.equal(
    formatEta("2026-12-31T17:30:00Z", "vi"),
    "Dự kiến hoạt động lại lúc 00:30, 01/01/2027 (giờ Việt Nam).",
  );
});
