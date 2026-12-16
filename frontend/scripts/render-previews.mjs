import fs from "node:fs/promises";
import React from "react";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { renderToReadableStream } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { createServer, loadEnv } from "vite";

const environment = loadEnv("development", process.cwd(), "VITE_");

const vite = await createServer({
  cacheDir: "artifacts/render-previews/.vite",
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
});
const { default: App } = await vite.ssrLoadModule("/src/app/App.tsx");
const { i18n } = await vite.ssrLoadModule("/src/shared/i18n/config.ts");
const auditLanguage = process.env.HELIX_UI_LANGUAGE === "vi" ? "vi" : "en";
await i18n.changeLanguage(auditLanguage);
const routeSource = await fs.readFile(
  new URL("../src/app/App.tsx", import.meta.url),
  "utf8",
);
// Navigate runs in a client effect and intentionally has no SSR markup. Read only
// literal, unwrapped aliases from the real registry and audit their destination;
// do not accept arbitrary empty routes as a successful render.
const staticRedirects = new Map(
  Array.from(
    routeSource.matchAll(
      /<Route\s+path="([^"]+)"\s+element=\{<Navigate\s+to="([^"]+)"\s+replace\s*\/>\}\s*\/>/g,
    ),
    (match) => [match[1], match[2]],
  ),
);

function renderDestination(route) {
  const visited = new Set();
  while (staticRedirects.has(route)) {
    if (visited.has(route)) throw new Error(`Redirect cycle at ${route}`);
    visited.add(route);
    route = staticRedirects.get(route);
  }
  return route;
}
const css = await fs.readFile(
  new URL("../src/index.css", import.meta.url),
  "utf8",
);
const vietnameseText =
  /[ăâđêôơưĂÂĐÊÔƠƯáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/;
const mojibakeText =
  /Ã[\u0080-\u00bf]|Â[\u0080-\u00bf]|á»[\u0080-\u00bf]|â€|ï¿½|\uFFFD/;

const routes = [
  "/welcome",
  "/login",
  "/forgot-password",
  "/first-login",
  "/profile",
  "/notifications",
  "/admin",
  "/admin/users",
  "/admin/users/import",
  "/admin/import-reviews",
  "/admin/import-reviews/1",
  "/admin/config",
  "/admin/timetable",
  "/admin/audit",
  "/admin/maintenance",
  "/admin/monitoring",
  "/admin/monitoring?tab=queues",
  "/admin/monitoring?tab=security",
  "/admin/monitoring?tab=server",
  "/admin/ai-reports/academic-assistant",
  "/admin/ai-reports",
  "/admin/ai-reports/practice-conversation",
  "/coordinator",
  "/coordinator/dashboard-preview",
  "/coordinator/monitoring",
  "/coordinator/monitoring/tasks",
  "/coordinator/monitoring/operations",
  "/coordinator/monitoring/learning",
  "/coordinator/monitoring/students",
  "/coordinator/programs",
  "/coordinator/structure",
  "/coordinator/programs/1",
  "/coordinator/programs/1/courses",
  "/coordinator/courses",
  "/coordinator/courses/1",
  "/coordinator/courses/1/classes",
  "/coordinator/classes",
  "/coordinator/classes/1",
  "/coordinator/classes/1/setup",
  "/coordinator/classes/1/sessions",
  "/coordinator/classes/1/schedule",
  "/coordinator/classes/1/mentor",
  "/coordinator/enrollment",
  "/coordinator/import-reviews",
  "/coordinator/import-reviews/1",
  "/coordinator/sessions",
  "/coordinator/timetable",
  "/coordinator/assessments",
  "/coordinator/question-bank",
  "/coordinator/question-bank/ai/preview-expired",
  "/coordinator/question-bank/sets/new",
  "/coordinator/question-bank/sets/set-1051",
  "/coordinator/assessments/results",
  "/mentor",
  "/mentor/monitoring",
  "/mentor/monitoring/learning",
  "/mentor/monitoring/students",
  "/mentor/classes",
  "/mentor/classes/a2-01",
  "/mentor/session",
  "/mentor/materials",
  "/mentor/assignments",
  "/mentor/grading",
  "/mentor/meet",
  "/mentor/timetable",
  "/student",
  "/student/courses",
  "/student/proficiency",
  "/student/sessions",
  "/student/timetable",
  "/student/classes/1/sessions/3",
  "/student/assignments",
  "/student/assignments/as-108",
  "/student/grades",
  "/student/grades/as-102",
  "/student/learning",
  "/student/self-study",
  "/student/proficiency",
  "/student/assessments",
  "/hope-school-rep",
  "/hope-school-rep/monitoring",
  "/hope-school-rep/monitoring/learning",
  "/hope-school-rep/monitoring/students",
  "/hope-school-rep/students",
  "/hope-school-rep/classes",
  "/hope-school-rep/import",
  "/hope-school-rep/import/history",
  "/hope-school-rep/import/history/1",
  "/student/wallet",
  "/student/learning?category=roleplay",
];

function roleForPath(path) {
  if (path.startsWith("/admin")) return "Admin";
  if (path.startsWith("/coordinator")) return "Coordinator";
  if (path.startsWith("/mentor")) return "Mentor";
  if (path.startsWith("/student")) return "Student";
  if (path.startsWith("/hope-school")) return "HopeSchoolRepresentative";
  return path === "/profile" || path === "/notifications" ? "Student" : null;
}

async function render(path) {
  const role = roleForPath(path);
  const initialSession = role
    ? {
        user: {
          id: 1,
          email: "route-test@example.com",
          fullName: "Route Test",
          role,
          status: "Active",
        },
      }
    : null;
  // Match main.tsx: form navigation guards require a data router.
  const router = createMemoryRouter(
    [
      {
        path: "*",
        element: React.createElement(App, { initialSession, restore: false }),
      },
    ],
    { initialEntries: [path] },
  );
  const application = React.createElement(RouterProvider, { router });
  const googleClientId = environment.VITE_GOOGLE_CLIENT_ID;
  const content = googleClientId
    ? React.createElement(
        GoogleOAuthProvider,
        { clientId: googleClientId },
        application,
      )
    : application;

  const stream = await renderToReadableStream(content);
  await stream.allReady;
  return new Response(stream).text();
}

const failures = [];
for (const route of routes) {
  try {
    const destination = renderDestination(route);
    const markup = await render(destination);
    if (!markup || markup.length < 100)
      throw new Error(`Empty SSR output for ${route}`);
    if (auditLanguage === "en" && vietnameseText.test(markup))
      throw new Error(`Vietnamese UI text found in ${route}`);
    if (mojibakeText.test(markup))
      throw new Error(`Mojibake found in ${route}`);
    console.log(
      `OK ${route}${destination === route ? "" : ` -> ${destination}`} ${markup.length}`,
    );
  } catch (error) {
    failures.push({ route, error: error.message });
  }
}

async function writePreview(path, filename, title) {
  const markup = await render(path);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${css}</style></head><body><div id="root">${markup}</div></body></html>`;
  await fs.writeFile(
    new URL(`../artifacts/ssr/${filename}`, import.meta.url),
    html,
  );
}

await fs.mkdir(new URL("../artifacts/ssr/", import.meta.url), {
  recursive: true,
});
await writePreview(
  "/login",
  "preview-login-static.html",
  "HELIX Login Preview",
);
await writePreview(
  "/student",
  "preview-student-static.html",
  "HELIX Student Preview",
);
await writePreview(
  "/mentor/grading",
  "preview-grading-static.html",
  "HELIX Grading Preview",
);
await vite.close();
if (failures.length) {
  console.error(JSON.stringify({ failures }, null, 2));
  process.exitCode = 1;
}
