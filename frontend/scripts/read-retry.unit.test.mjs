// Real HTTP round trips against a local server: reads get one retry, writes are never replayed.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import axios from "axios";
import { retryReadOnce, shouldRetryRead } from "../src/shared/api/readRetry.ts";

const hits = new Map();
const server = createServer((req, res) => {
  const key = `${req.method} ${req.url}`;
  const count = (hits.get(key) ?? 0) + 1;
  hits.set(key, count);
  const ok = () =>
    res
      .writeHead(200, { "content-type": "application/json" })
      .end('{"ok":true}');
  if (req.url === "/flaky-503")
    return count === 1 ? res.writeHead(503).end() : ok();
  if (req.url === "/always-503") return res.writeHead(503).end();
  if (req.url === "/flaky-reset")
    return count === 1 ? req.socket.destroy() : ok();
  if (req.url === "/server-error") return res.writeHead(500).end();
  if (req.url === "/not-found") return res.writeHead(404).end();
  if (req.url === "/slow") return setTimeout(ok, 300);
  return ok();
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const api = axios.create({
  baseURL: `http://127.0.0.1:${server.address().port}`,
});
// Same wiring as client.ts, with a short delay so the suite stays fast.
api.interceptors.response.use(
  (response) => response,
  (error) =>
    shouldRetryRead(error)
      ? retryReadOnce((config) => api(config), error, 10)
      : Promise.reject(error),
);
const count = (method, url) => hits.get(`${method} ${url}`) ?? 0;
test.after(() => server.close());
test.beforeEach(() => hits.clear());

test("ReadRetry_GetAfterGatewayError_RetriesOnceAndSucceeds", async () => {
  const { data } = await api.get("/flaky-503");
  assert.deepEqual(data, { ok: true });
  assert.equal(count("GET", "/flaky-503"), 2);
});

test("ReadRetry_GetAfterDroppedConnection_RetriesOnceAndSucceeds", async () => {
  const { data } = await api.get("/flaky-reset");
  assert.deepEqual(data, { ok: true });
  assert.equal(count("GET", "/flaky-reset"), 2);
});

test("ReadRetry_GetThatKeepsFailing_StopsAfterOneRetry", async () => {
  await assert.rejects(
    api.get("/always-503"),
    (e) => e.response?.status === 503,
  );
  assert.equal(count("GET", "/always-503"), 2);
});

test("ReadRetry_WritesAreNeverReplayed", async () => {
  for (const method of ["post", "put", "patch", "delete"]) {
    await assert.rejects(
      api.request({ method, url: "/flaky-503", data: { amount: 10 } }),
      (e) => e.response?.status === 503,
    );
    assert.equal(
      count(method.toUpperCase(), "/flaky-503"),
      1,
      `${method} must be sent exactly once`,
    );
  }
  await assert.rejects(
    api.post("/flaky-reset", { amount: 10 }),
    (e) => !e.response,
  );
  assert.equal(count("POST", "/flaky-reset"), 1);
});

test("ReadRetry_ApplicationErrorsAreNotRetried", async () => {
  await assert.rejects(
    api.get("/server-error"),
    (e) => e.response?.status === 500,
  );
  await assert.rejects(
    api.get("/not-found"),
    (e) => e.response?.status === 404,
  );
  assert.equal(count("GET", "/server-error"), 1);
  assert.equal(count("GET", "/not-found"), 1);
});

test("ReadRetry_CancelledReadIsNotRetried", async () => {
  const controller = new AbortController();
  const pending = api.get("/slow", { signal: controller.signal });
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(pending, (e) => axios.isCancel(e));
  await new Promise((resolve) => setTimeout(resolve, 350));
  assert.ok(count("GET", "/slow") <= 1, "a cancelled read is never sent again");
});

test("ReadRetry_TimedOutReadIsNotRetried", async () => {
  await assert.rejects(
    api.get("/slow", { timeout: 50 }),
    (e) => e.code === "ECONNABORTED",
  );
  await new Promise((resolve) => setTimeout(resolve, 350));
  assert.equal(count("GET", "/slow"), 1);
});
