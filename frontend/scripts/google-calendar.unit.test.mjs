// Render the real panel with isolated query fixtures; no browser or live API mutations.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const vite = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  configFile: false,
  appType: "custom",
  logLevel: "silent",
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  },
  server: { middlewareMode: true },
});
after(() => vite.close());
const { default: Shortcut, GoogleCalendarPanel: Panel } =
  await vite.ssrLoadModule(
    "/src/features/sessions/components/GoogleCalendarConnection.tsx",
  );
const { AuthProvider } = await vite.ssrLoadModule(
  "/src/features/auth/AuthContext.tsx",
);
const { changeLanguage } = await vite.ssrLoadModule(
  "/src/shared/i18n/index.ts",
);
const h = React.createElement;

async function render(status, role = "Student", component = Panel) {
  await changeLanguage("vi");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(["google-calendar", 123], status);
  const result = renderToStaticMarkup(
    h(
      QueryClientProvider,
      { client },
      h(
        MemoryRouter,
        {
          initialEntries: ["/profile?tab=calendar&googleCalendar=connected"],
        },
        h(
          AuthProvider,
          {
            restore: false,
            initialSession: {
              user: {
                id: 123,
                role,
                fullName: "Demo",
                email: "demo@example.test",
              },
            },
          },
          h(component),
        ),
      ),
    ),
  );
  client.clear();
  return result;
}
const disconnected = {
  available: true,
  connected: false,
  phase: "Disconnected",
  email: null,
  lastSyncedAt: null,
  eventCount: 0,
  calendarUrl: null,
};

for (const role of ["Admin", "Coordinator", "Mentor", "Student"])
  test(`${role} receives the same real connection panel`, async () => {
    const html = await render(disconnected, role);
    assert.match(html, /Kết nối Google Calendar/);
    assert.match(html, /Bạn chưa kết nối Google Calendar/);
    assert.doesNotMatch(html, /Đã kết nối/);
  });

test("missing setup does not pretend to connect or offer an unusable action", async () => {
  const html = await render({
    ...disconnected,
    available: false,
    phase: "Unavailable",
  });
  assert.match(html, /Google Calendar đang được thiết lập/);
  assert.doesNotMatch(html, />Kết nối Google Calendar</);
});

test("connected state displays actual account, saved count and Google calendar link", async () => {
  const html = await render({
    ...disconnected,
    connected: true,
    phase: "Connected",
    email: "student@example.test",
    lastSyncedAt: "2026-11-24T04:00:00Z",
    eventCount: 12,
    calendarUrl: "https://calendar.google.com/calendar/u/0/r?cid=test",
  });
  assert.match(html, /student@example.test/);
  assert.match(html, /Buổi học đã đồng bộ/);
  assert.match(html, />12</);
  assert.doesNotMatch(html, /Đồng bộ ngay/);
  assert.match(html, /Đang tự động cập nhật/);
  assert.match(html, /href="https:\/\/calendar.google.com/);
  assert.match(html, /Ngắt kết nối/);
});

test("a revoked grant asks for reconnection rather than reporting success", async () => {
  const html = await render({
    ...disconnected,
    connected: true,
    phase: "Reconnect",
    email: "student@example.test",
  });
  assert.match(html, /Kết nối lại/);
  assert.match(html, /Google cần bạn xác nhận lại quyền truy cập lịch/);
  // The heading says what is needed instead of claiming the account is connected.
  assert.match(html, /Cần kết nối lại/);
  assert.doesNotMatch(html, /Đã kết nối/);
  assert.doesNotMatch(html, />Đồng bộ ngay</);
});

test("the timetable shortcut opens the profile tab and flags a needed reconnection", async () => {
  const connected = await render(
    {
      ...disconnected,
      connected: true,
      phase: "Connected",
      email: "student@example.test",
    },
    "Student",
    Shortcut,
  );
  assert.match(connected, /href="\/profile\?tab=calendar"/);
  assert.match(connected, /aria-label="Đã kết nối"/);
  const expired = await render(
    {
      ...disconnected,
      connected: true,
      phase: "Reconnect",
      email: "student@example.test",
    },
    "Student",
    Shortcut,
  );
  assert.match(expired, /aria-label="Cần kết nối lại"/);
  assert.doesNotMatch(expired, /aria-label="Đã kết nối"/);
});

test("queued work reports pending progress instead of a completed synchronization", async () => {
  const html = await render({
    ...disconnected,
    connected: true,
    phase: "Queued",
    email: "student@example.test",
  });
  assert.match(html, /Chờ đồng bộ/);
  assert.match(html, /Chưa đồng bộ/);
  assert.match(html, /Đang đồng bộ/);
  assert.doesNotMatch(html, /Lịch Google đã được cập nhật/);
});
