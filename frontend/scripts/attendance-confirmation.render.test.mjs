import assert from "node:assert/strict";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const vite = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  configFile: false,
  appType: "custom",
  logLevel: "silent",
  esbuild: { jsx: "automatic" },
  cacheDir: join(tmpdir(), "helix-attendance-confirmation-ssr"),
  resolve: {
    alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  },
  server: { middlewareMode: true, hmr: false, watch: null },
  plugins: [
    {
      name: "attendance-fixture",
      enforce: "pre",
      transform(code, id) {
        if (id.endsWith("/shared/hooks/useApiResource.ts"))
          return `export const useApiResource=()=>globalThis.__attendanceFixture; export const pageItems=x=>x?.items??[]; export const pageCount=x=>x?.totalPages??0;`;
        if (id.endsWith("/features/auth/AuthContext.tsx"))
          return `export const useAuth=()=>({user:{id:7,role:"Mentor"}});`;
      },
      resolveId(id) {
        if (id === "@/shared/hooks/useApiResource")
          return "\0attendance-resource";
        if (id === "@/features/auth/AuthContext") return "\0attendance-auth";
      },
      load(id) {
        if (id === "\0attendance-resource")
          return `export const useApiResource=()=>globalThis.__attendanceFixture; export const pageItems=x=>x?.items??[]; export const pageCount=x=>x?.totalPages??0;`;
        if (id === "\0attendance-auth")
          return `export const useAuth=()=>({user:{id:7,role:"Mentor"}});`;
      },
    },
  ],
});
after(() => {
  delete globalThis.__attendanceFixture;
  return vite.close();
});
const runtime = await vite.ssrLoadModule("/src/shared/i18n/config.ts");
const { SessionStudentsTab } = await vite.ssrLoadModule(
  "/src/features/mentor/components/SessionStudentsTab.tsx",
);
const client = new QueryClient();
const row = (id, status, recordingState) => ({
  id,
  sessionId: 1,
  studentId: id,
  studentName: `Student ${id}`,
  status,
  recordingState,
  isRecorded: recordingState === "Confirmed",
  isLocked: false,
  editableFrom: "2026-11-01T01:00:00Z",
  editableUntil: "2026-11-01T17:00:00Z",
  serverNow: "2026-11-01T03:00:00Z",
});
function render() {
  return renderToStaticMarkup(
    React.createElement(
      QueryClientProvider,
      { client },
      React.createElement(SessionStudentsTab, {
        sessionId: 1,
        classId: 1,
        isSessionMentor: true,
      }),
    ),
  );
}
test("real roster renders verification and whole-session counts in English and Vietnamese", async () => {
  globalThis.__attendanceFixture = {
    data: {
      items: [
        row(1, null, "NeedsReview"),
        row(2, null, "NotRecorded"),
        row(3, "Absent", "Confirmed"),
      ],
      pageNumber: 1,
      pageSize: 20,
      totalCount: 25,
      totalPages: 2,
      summary: {
        expected: 25,
        confirmed: 3,
        present: 2,
        absent: 1,
        needsReview: 1,
        notRecorded: 21,
      },
    },
    reload: () => {},
    setData: () => {},
  };
  await runtime.i18n.changeLanguage("en");
  const en = render();
  assert.match(en, /Needs verification/);
  assert.match(en, /Not recorded/);
  assert.match(en, /Confirmed 3\/25/);
  assert.match(en, /22 not yet confirmed/);
  assert.doesNotMatch(en, /undefined|NaN/);
  await runtime.i18n.changeLanguage("vi");
  const vi = render();
  assert.match(vi, /Cần xác minh/);
  assert.match(vi, /Chưa điểm danh/);
  assert.match(vi, /Đã xác nhận 3\/25/);
  assert.match(vi, /22 lượt chưa xác nhận/);
  assert.doesNotMatch(vi, /academic:attendanceConfirmation/);
});
test("closing edits cannot turn pending rows into absent results", async () => {
  await runtime.i18n.changeLanguage("en");
  const rows = [row(1, null, "NotRecorded"), row(2, null, "NeedsReview")].map(
    (r) => ({ ...r, isLocked: true, serverNow: "2026-11-01T17:00:00Z" }),
  );
  globalThis.__attendanceFixture = {
    data: {
      items: rows,
      pageNumber: 1,
      pageSize: 20,
      totalCount: 2,
      totalPages: 1,
      summary: {
        expected: 2,
        confirmed: 0,
        present: 0,
        absent: 0,
        needsReview: 1,
        notRecorded: 1,
      },
    },
    reload: () => {},
  };
  const html = render();
  assert.match(html, /unresolved attendance remains unrecorded/);
  assert.match(html, /0<!-- --> Absent|0 Absent/);
  assert.doesNotMatch(html, /aria-label="Mark Student/);
});

test("an old API automatic absence retains NeedsReview through roster normalization", async () => {
  await runtime.i18n.changeLanguage("en");
  const legacy = {
    ...row(1, "Absent", "Confirmed"),
    recordingState: undefined,
    isRecorded: true,
    recordedBy: null,
    recordedAt: "2026-11-01T02:00:00Z",
  };
  globalThis.__attendanceFixture = {
    data: {
      items: [legacy],
      pageNumber: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
    },
    reload: () => {},
  };
  const html = render();
  assert.match(html, /Needs verification/);
  assert.match(html, /aria-label="Mark Student 1 Absent" aria-pressed="false"/);
});
