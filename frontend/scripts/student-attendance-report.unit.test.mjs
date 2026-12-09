import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const source = readFileSync(
  new URL(
    "../src/features/student/components/StudentAttendanceReport.tsx",
    import.meta.url,
  ),
  "utf8",
);
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function render(records, options = {}) {
  const module = { exports: {} };
  const h = React.createElement;
  const byClass = new Map([[8, records]]);
  const imports = {
    "react-router-dom": {
      Link: ({ to, children, ...props }) =>
        h("a", { ...props, href: to }, children),
    },
    "@/components/common/AsyncStates": {
      EmptyState: () => h("p", null, "empty"),
      ErrorState: () => h("p", null, "error"),
      SkeletonState: () => h("p", null, "loading"),
    },
    "@/features/attendance/api/attendanceApi": { attendanceApi: {} },
    "@/features/auth/AuthContext": { useAuth: () => ({ user: { id: 1 } }) },
    "@/shared/hooks/useApiResource": {
      useApiResource: () => ({ data: byClass, loading: false, error: null }),
    },
    "@/shared/api/collectPagedItems": {},
    "@/shared/i18n": {
      useTranslation: () => ({
        t: (key, values) =>
          key === "sessionShort" ? `Lesson ${values.number}` : key,
      }),
    },
    "@/shared/utils/cn": {
      cn: (...parts) => parts.filter(Boolean).join(" "),
    },
    "@/shared/utils/date": { formatDate: (date) => date },
  };
  new Function("require", "module", "exports", code)(
    (name) => (name in imports ? imports[name] : require(name)),
    module,
    module.exports,
  );
  return renderToStaticMarkup(
    h(module.exports.default, {
      classes: [
        {
          classId: 8,
          className: "Class 8",
          mentorName: "Mentor",
          sessions: [1, 2, 3].map((id) => ({
            id,
            classSessionNumber: id,
            sessionDate: "2020-01-01",
            startTime: "07:00:00",
            endTime: "09:00:00",
            status: "Done",
          })),
        },
      ],
      initialClassId: 8,
      showClassFilter: true,
      ...options,
    }),
  );
}

test("recorded absences show red crosses and presence shows a green tick", () => {
  const html = render(
    new Map([
      [1, { status: "Absent" }],
      [2, { status: "Present" }],
    ]),
  );
  assert.match(html, /text-red-700/);
  assert.match(html, /lucide-x/);
  assert.match(html, /text-emerald-700/);
  assert.equal((html.match(/lucide-check/g) ?? []).length, 1);
  assert.match(html, /attendancePendingShort/);
  assert.match(html, /href="\/student\/classes\/8\/sessions\/3"/);
});

test("elapsed and Done lessons without saved attendance never become present or absent", () => {
  const html = render(new Map());
  assert.equal((html.match(/lucide-check|lucide-x/g) ?? []).length, 0);
  assert.doesNotMatch(html, /attendance\.Late|attendance\.Excused/);
});

test("legacy Late records display as Present with no Late or Excused summary filter", () => {
  const html = render(new Map([[1, { status: "Late" }]]));
  assert.match(html, /attendance\.Present/);
  assert.match(html, /lucide-check/);
  assert.doesNotMatch(html, /attendance\.Late|attendance\.Excused/);
});

test("single-class tab collapses session rows until clicked and all-classes mode renders donut cards", () => {
  const collapsedHtml = render(new Map([[1, { status: "Present" }]]), {
    showClassFilter: false,
  });
  assert.match(collapsedHtml, /aria-expanded="false"/);
  assert.doesNotMatch(collapsedHtml, /<ul /);

  const overviewHtml = render(new Map([[1, { status: "Present" }]]), {
    initialClassId: null,
    showClassFilter: true,
  });
  assert.match(overviewHtml, /Class 8/);
  assert.match(overviewHtml, /100%/);
});
