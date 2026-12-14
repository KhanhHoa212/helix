import assert from "node:assert/strict";
import test from "node:test";
import {
  getServerUnreachable,
  isMaintenanceFailure,
  isServerUnreachableFailure,
  markServerReachable,
  markServerUnreachable,
  probeServer,
  reportSuspectedOutage,
  returnPathOf,
  subscribeServerUnreachable,
} from "../src/shared/api/connectionStatus.ts";

const http = (status, data) => ({ response: { status, data } });

test("isMaintenanceFailure", () => {
  assert.equal(isMaintenanceFailure(http(503, { code: "MAINTENANCE" })), true);
  assert.equal(
    isMaintenanceFailure(http(503, { code: "DATABASE_BUSY" })),
    false,
  );
  assert.equal(isMaintenanceFailure(http(500, { code: "MAINTENANCE" })), false);
  assert.equal(isMaintenanceFailure(undefined), false);
});

test("isServerUnreachableFailure", () => {
  assert.equal(isServerUnreachableFailure({ code: "ERR_NETWORK" }), true);
  assert.equal(isServerUnreachableFailure({ code: "ERR_CANCELED" }), false);
  assert.equal(isServerUnreachableFailure({ code: "ECONNABORTED" }), false);
  assert.equal(isServerUnreachableFailure({ code: "ETIMEDOUT" }), false);
  assert.equal(isServerUnreachableFailure(http(502)), true);
  assert.equal(isServerUnreachableFailure(http(504)), true);
  assert.equal(
    isServerUnreachableFailure(http(503, { code: "DATABASE_BUSY" })),
    true,
  );
  assert.equal(
    isServerUnreachableFailure(http(503, { code: "MAINTENANCE" })),
    false,
  );
  for (const status of [500, 404, 401, 429])
    assert.equal(isServerUnreachableFailure(http(status)), false);
  assert.equal(isServerUnreachableFailure(null), false);
});

test("returnPathOf joins path, query and hash", () => {
  assert.equal(
    returnPathOf({
      pathname: "/coordinator/classes",
      search: "?q=a b",
      hash: "#x",
    }),
    "/coordinator/classes?q=a b#x",
  );
});

const fresh = (name) =>
  import(`../src/shared/api/connectionStatus.ts?case=${name}`);
const here = {
  pathname: "/coordinator/classes",
  search: "?tab=students",
  hash: "",
};

test("redirectToMaintenancePage stores the return path and navigates once", async () => {
  const { redirectToMaintenancePage: redirect } = await fresh("once");
  const urls = [];
  const sets = [];
  const storage = { setItem: (k, v) => sets.push([k, v]) };
  for (let i = 0; i < 6; i++) redirect((url) => urls.push(url), here, storage);
  assert.deepEqual(sets, [
    ["helix.maintenance.returnTo", "/coordinator/classes?tab=students"],
  ]);
  assert.deepEqual(urls, ["/maintenance"]);
});

test("redirectToMaintenancePage still navigates when storage throws", async () => {
  const { redirectToMaintenancePage: redirect } = await fresh("throwing");
  const urls = [];
  redirect(
    (url) => urls.push(url),
    here,
    {
      setItem: () => {
        throw new Error("quota");
      },
    },
  );
  assert.deepEqual(urls, ["/maintenance"]);
});

test("redirectToMaintenancePage still navigates without storage", async () => {
  const { redirectToMaintenancePage: redirect } = await fresh("null");
  const urls = [];
  redirect((url) => urls.push(url), here, null);
  assert.deepEqual(urls, ["/maintenance"]);
});

test("unreachable store notifies only on change", () => {
  let calls = 0;
  const unsubscribe = subscribeServerUnreachable(() => calls++);
  markServerUnreachable();
  markServerUnreachable();
  assert.equal(calls, 1);
  assert.equal(getServerUnreachable(), true);
  markServerReachable();
  assert.equal(calls, 2);
  assert.equal(getServerUnreachable(), false);
  unsubscribe();
  markServerUnreachable();
  assert.equal(calls, 2);
  markServerReachable();
});

const reply = (status, body) => async () => new Response(body, { status });

test("probeServer classifies the reply", async () => {
  assert.equal(await probeServer(reply(200, "{}")), "up");
  assert.equal(
    await probeServer(reply(503, '{"code":"MAINTENANCE"}')),
    "maintenance",
  );
  assert.equal(await probeServer(reply(503, "")), "down");
  assert.equal(
    await probeServer(reply(503, '{"code":"DATABASE_BUSY"}')),
    "down",
  );
  assert.equal(await probeServer(reply(502, "")), "down");
  assert.equal(
    await probeServer(async () => {
      throw new TypeError("network");
    }),
    "down",
  );
});

test("probeServer requests the status endpoint uncached", async () => {
  let seen;
  await probeServer(async (input, init) => {
    seen = { input, init };
    return new Response("{}", { status: 200 });
  });
  assert.equal(seen.input, "/api/system/maintenance");
  assert.equal(seen.init.cache, "no-store");
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("reportSuspectedOutage acts on the probe result", async () => {
  markServerReachable();
  let maintenance = 0;
  reportSuspectedOutage(
    async () => "up",
    () => maintenance++,
  );
  await settle();
  assert.equal(getServerUnreachable(), false);
  reportSuspectedOutage(
    async () => "maintenance",
    () => maintenance++,
  );
  await settle();
  assert.equal(maintenance, 1);
  assert.equal(getServerUnreachable(), false);
  reportSuspectedOutage(
    async () => "down",
    () => maintenance++,
  );
  await settle();
  assert.equal(getServerUnreachable(), true);
  markServerReachable();
});

test("reportSuspectedOutage shares one probe and skips when unreachable", async () => {
  markServerReachable();
  let calls = 0;
  let release;
  const probe = () => {
    calls++;
    return new Promise((resolve) => (release = resolve));
  };
  reportSuspectedOutage(probe, () => {});
  reportSuspectedOutage(probe, () => {});
  assert.equal(calls, 1);
  release("up");
  await settle();
  markServerUnreachable();
  reportSuspectedOutage(probe, () => {});
  assert.equal(calls, 1);
  markServerReachable();
});

test("reportSuspectedOutage treats a rejected probe as down", async () => {
  markServerReachable();
  reportSuspectedOutage(
    () => Promise.reject(new Error("x")),
    () => {},
  );
  await settle();
  assert.equal(getServerUnreachable(), true);
  markServerReachable();
});
