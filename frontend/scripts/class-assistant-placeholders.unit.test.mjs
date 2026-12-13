import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  PROMPT_PLACEHOLDERS,
  findFirstPlaceholder,
} from "../src/features/class-assistant/utils/promptPlaceholders.ts";

const readLocale = (name) =>
  JSON.parse(
    readFileSync(
      new URL(`../src/shared/i18n/locales/${name}.json`, import.meta.url),
      "utf8",
    ),
  ).classAssistant;

test("findFirstPlaceholder returns the range of a placeholder in a sentence", () => {
  const text = "Tạo lớp cho khóa <tên khóa>, học thứ 2";
  const start = text.indexOf("<tên khóa>");
  assert.deepEqual(findFirstPlaceholder(text), {
    start,
    end: start + "<tên khóa>".length,
  });
});

test("findFirstPlaceholder picks the earliest occurrence", () => {
  const text = "<tên lớp> rồi <tên chương trình>";
  assert.deepEqual(findFirstPlaceholder(text), {
    start: 0,
    end: "<tên lớp>".length,
  });
});

test("findFirstPlaceholder finds an English placeholder", () => {
  const text = "Show mentor <mentor name> next week";
  const start = text.indexOf("<mentor name>");
  assert.deepEqual(findFirstPlaceholder(text), {
    start,
    end: start + "<mentor name>".length,
  });
});

test("findFirstPlaceholder ignores plain angle brackets and clean text", () => {
  assert.equal(findFirstPlaceholder("điểm < 5 và > 3"), null);
  assert.equal(findFirstPlaceholder("Liệt kê các khóa học đang mở"), null);
});

test("every <...> in the chip prompts is a known placeholder", () => {
  for (const name of ["vi", "en"]) {
    const chips = readLocale(name).empty.chips;
    for (const [id, chip] of Object.entries(chips)) {
      for (const token of chip.prompt.match(/<[^<>]*>/g) ?? []) {
        assert.ok(
          PROMPT_PLACEHOLDERS.includes(token),
          `${name}.${id} has unknown placeholder ${token}`,
        );
      }
    }
  }
});

test("lookup prompts carry placeholders instead of real names", () => {
  const vi = readLocale("vi").empty.chips;
  const en = readLocale("en").empty.chips;
  assert.ok(vi.classInfo.prompt.includes("<tên lớp>"));
  assert.ok(vi.mentorSchedule.prompt.includes("<tên mentor>"));
  assert.ok(vi.mentorFree.prompt.includes("<tên mentor>"));
  assert.ok(vi.createAll.prompt.includes("<tên chương trình>"));
  assert.ok(vi.createAll.prompt.includes("<tên khóa>"));
  assert.ok(en.classInfo.prompt.includes("<class name>"));
  assert.ok(en.mentorSchedule.prompt.includes("<mentor name>"));
  assert.ok(en.mentorFree.prompt.includes("<mentor name>"));
  assert.ok(en.createAll.prompt.includes("<program name>"));
  assert.ok(en.createAll.prompt.includes("<course name>"));
});

test("no chip prompt keeps the old example names", () => {
  for (const name of ["vi", "en"]) {
    for (const [id, chip] of Object.entries(readLocale(name).empty.chips)) {
      assert.ok(
        !chip.prompt.includes("AI cơ bản") &&
          !chip.prompt.includes("Tiếng Anh Giao tiếp"),
        `${name}.${id} still has an old example name`,
      );
    }
  }
});

test("both locales have the two quick-start group headings", () => {
  for (const name of ["vi", "en"]) {
    const groups = readLocale(name).empty.groups;
    assert.ok(groups?.create, `${name} groups.create`);
    assert.ok(groups?.lookup, `${name} groups.lookup`);
  }
});
