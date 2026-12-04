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
function render(records) {
  const module = { exports: {} };
  const h = React.createElement;
  const imports = {
    "react-router-dom": {
      Link: ({ to, children, ...props }) =>
        h("a", { ...props, href: to }, children),
    },
    "@/components/ui": {
      DataTable: ({ rows, columns }) =>
        h(
          "table",
          null,
          h(
            "tbody",
            null,
            rows.map((row) =>
              h(
                "tr",
                { key: row.id },
                columns.map((column) =>
                  h("td", { key: column.key }, column.render(row)),
                ),
              ),
            ),
          ),
        ),
    },
    "@/components/common/SelectControl": { SelectControl: () => null },
    "@/components/common/AsyncStates": {
      EmptyState: () => h("p", null, "empty"),
      ErrorState: () => h("p", null, "error"),
      SkeletonState: () => h("p", null, "loading"),
    },
    "@/features/attendance/api/attendanceApi": { attendanceApi: {} },
    "@/features/auth/AuthContext": { useAuth: () => ({ user: { id: 1 } }) },
    "@/shared/hooks/useApiResource": {
      useApiResource: () => ({ data: records, loading: false, error: null }),
    },
    "@/shared/api/collectPagedItems": {},
    "@/shared/i18n": {
      useTranslation: () => ({
        t: (key, values) =>
          key === "sessionShort" ? `Lesson ${values.number}` : key,
      }),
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
  assert.match(html, /bg-red-50 text-red-700/);
  assert.match(html, /lucide-x/);
  assert.match(html, /bg-emerald-50 text-emerald-700/);
  assert.equal((html.match(/lucide-check/g) ?? []).length, 1);
  assert.match(html, /attendance\.pending/);
  assert.match(html, /href="\/student\/classes\/8\/sessions\/3"/);
});
test("elapsed and Done lessons without saved attendance never become present or absent", () => {
  const html = render(new Map());
  assert.equal((html.match(/lucide-check|lucide-x/g) ?? []).length, 0);
  assert.doesNotMatch(
    html,
    /bg-red-50 text-red-700|bg-emerald-50 text-emerald-700/,
  );
  assert.doesNotMatch(html, /attendance\.Late|attendance\.Excused/);
});
test("legacy Late records display as Present with no Late or Excused summary filter", () => {
  const html = render(new Map([[1, { status: "Late" }]]));
  assert.match(html, /attendance\.Present/);
  assert.match(html, /lucide-check/);
  assert.doesNotMatch(
    html,
    /attendance\.Late|attendance\.Excused|lucide-clock/,
  );
});
