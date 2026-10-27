// Real published host + built React, with fake credentials, workers OFF and an unreachable local DB.
// Never logs into Azure, calls Supabase/R2/SMTP, applies migrations or writes learning records.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, access, readdir } from "node:fs/promises";
import { resolve, join, basename } from "node:path";
import { chromium } from "playwright-core";

const publishDir = resolve(process.argv[2] || "");
assert(
  process.argv[2],
  "Pass the publish directory, not the ZIP, as the first argument.",
);
await access(join(publishDir, "Helix.API.dll"));
const index = await readFile(join(publishDir, "wwwroot/index.html"), "utf8");
assert(
  !index.includes("/@vite/client"),
  "Use the built frontend, not Vite development HTML.",
);
const env = { ...process.env };
for (const key of Object.keys(env)) {
  if (
    /^(ASPNETCORE_|DOTNET_ENVIRONMENT$|ConnectionStrings|DEFAULT_CONNECTION$|Jwt|JWT_|R2|SMTP|Smtp|Google|GOOGLE_|LocalOcr|BackgroundJobs|Frontend|Cors|ForwardedHeaders)/i.test(
      key,
    )
  )
    delete env[key];
}
Object.assign(env, {
  // DOTNET-only Production specifically guards against accidentally loading backend/.env.
  DOTNET_ENVIRONMENT: "Production",
  ConnectionStrings__DefaultConnection:
    "Host=127.0.0.1;Port=1;Database=unused;Username=unused;Password=private-test-marker;SSL Mode=VerifyFull;Timeout=1;Maximum Pool Size=2",
  Jwt__Secret: "synthetic-isolated-hosting-test-secret-at-least-32-bytes",
  FrontendBaseUrl: "https://helix.example.test",
  Cors__AllowedOrigins__0: "https://helix.example.test",
  BackgroundJobs__Enabled: "false",
  Frontend__Enabled: "true",
  LocalOcr__Enabled: "false",
  R2__AccessKeyId: "synthetic",
  R2__SecretAccessKey: "synthetic",
  R2__Endpoint: "https://storage.example.invalid",
  R2__BucketName: "unused",
});
const server = spawn(
  "dotnet",
  [join(publishDir, "Helix.API.dll"), "--urls=http://127.0.0.1:0"],
  {
    cwd: publishDir,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let logs = "",
  origin,
  browser;
const capture = (chunk) => {
  logs = (logs + chunk).slice(-20000);
  origin ||= logs.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
};
server.stdout.on("data", capture);
server.stderr.on("data", capture);
const checks = [];
try {
  for (
    let attempt = 0;
    attempt < 120 && !origin && server.exitCode === null;
    attempt++
  )
    await new Promise((resolve) => setTimeout(resolve, 250));
  assert(origin, `Isolated published host did not start. ${logs}`);
  assert.match(logs, /Background jobs are explicitly disabled/);
  const request = (path, options = {}) =>
    fetch(origin + path, {
      ...options,
      redirect: "manual",
      headers: { "X-Forwarded-Proto": "https", ...options.headers },
    });
  let response = await request("/health/live");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "healthy" });
  response = await request("/health/ready");
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: "unhealthy" });
  assert.match(response.headers.get("cache-control"), /no-store/);
  checks.push(
    "Liveness succeeds independently; readiness returns sanitized 503 when the isolated DB is unreachable",
  );

  for (const path of [
    "/",
    "/login",
    "/coordinator/classes/1/students",
    "/auth/setup-password?token=synthetic",
  ]) {
    response = await request(path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get("content-type"), /text\/html/);
    assert.equal(await response.text(), index);
    assert.equal(response.headers.get("cache-control"), "no-cache");
  }
  checks.push(
    "Root and deep links serve the same built SPA without caching stale index.html",
  );
  for (const path of [
    "/api/does-not-exist",
    "/API/does-not-exist",
    "/hubs/missing",
    "/health/missing",
    "/swagger/missing",
    "/assets/missing",
    "/assets/missing.js",
    "/templates/missing",
    "/appsettings.json",
    "/.env",
    "/.git/config",
  ]) {
    response = await request(path);
    assert.equal(response.status, 404, path);
    assert(!(await response.text()).includes('<div id="root">'), path);
  }
  response = await request("/api/auth/refresh");
  assert.equal(
    response.status,
    405,
    "An existing POST-only API must keep its 405, not become SPA/404",
  );
  response = await request("/api/programs");
  assert.equal(response.status, 401);
  response = await request("/hubs/notifications/negotiate?negotiateVersion=1", {
    method: "POST",
  });
  assert.equal(response.status, 401);
  checks.push(
    "Missing backend/assets remain 404; actual API/hub authorization and API method restrictions stay intact",
  );
  const asset = index.match(/(?:src|href)="(\/assets\/[^" ]+\.js)"/)?.[1];
  assert(asset);
  response = await request(asset);
  assert.equal(response.status, 200);
  assert.equal(
    response.headers.get("cache-control"),
    "public,max-age=31536000,immutable",
  );
  response = await request("/assets/roles/mentor-dashboard.jpg");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-cache");
  response = await request("/templates/helix-exercise-template.docx");
  assert.equal(response.status, 200);
  checks.push(
    "Fingerprinted bundles are immutable; stable image/template URLs revalidate and remain downloadable",
  );

  browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      // A build with Google enabled must still be tested without contacting Google.
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith("/api/"))
        return route.fulfill({ json: { isAuthenticated: false } });
      return route.continue();
    });
    await page.goto(origin + "/coordinator/classes/1/students");
    await page.waitForURL("**/welcome");
    await page
      .getByRole("button", { name: /sign in/i })
      .first()
      .waitFor();
    await page.reload();
    await page
      .getByRole("button", { name: /sign in/i })
      .first()
      .waitFor();
    assert.deepEqual(errors, []);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.close();
  }
  checks.push(
    "The published React build protects deep links and reloads Welcome without opening sign in at mobile/desktop widths (auth mocked)",
  );
  const files = await readdir(publishDir);
  assert(
    !files.some(
      (file) =>
        file === "appsettings.Development.json" || file.startsWith(".env"),
    ),
  );
  assert.equal(basename(publishDir), "publish");
  console.log(JSON.stringify({ status: "passed", checks }, null, 2));
} finally {
  try {
    await browser?.close();
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      const closed = new Promise((resolve) => server.once("close", resolve));
      server.kill();
      await closed;
    }
  }
}
