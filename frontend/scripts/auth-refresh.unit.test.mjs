import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import axios from "axios";
import ts from "typescript";

const root = path.resolve(import.meta.dirname, "..");
const compile = (file) =>
  ts.transpileModule(readFileSync(path.join(root, file), "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
const compiled = compile("src/shared/api/client.ts");
const compiledErrors = compile("src/shared/api/apiError.ts");
const compiledReadRetry = compile("src/shared/api/readRetry.ts");
const compiledConnection = compile("src/shared/api/connectionStatus.ts");
const compiledAuth = compile("src/features/auth/api/authApi.ts");

function fixture(adapter) {
  const require = createRequire(import.meta.url);
  const errors = { exports: {} };
  new Function("module", "exports", "require", compiledErrors)(
    errors,
    errors.exports,
    require,
  );
  const readRetry = { exports: {} };
  new Function("module", "exports", "require", compiledReadRetry)(
    readRetry,
    readRetry.exports,
    require,
  );
  const connection = { exports: {} };
  new Function("module", "exports", "require", compiledConnection)(
    connection,
    connection.exports,
    require,
  );
  const module = { exports: {} };
  new Function("module", "exports", "require", compiled)(
    module,
    module.exports,
    (name) => {
      if (name === "@/shared/api/apiError") return errors.exports;
      if (name === "@/shared/api/readRetry") return readRetry.exports;
      if (name === "@/shared/api/connectionStatus") return connection.exports;
      return require(name);
    },
  );
  module.exports.default.defaults.adapter = adapter;
  const auth = { exports: {} };
  new Function("module", "exports", "require", compiledAuth)(
    auth,
    auth.exports,
    (name) => (name === "@/shared/api/client" ? module.exports : require(name)),
  );
  return { ...module.exports, authApi: auth.exports.authApi };
}

test("GoogleSignIn_TimeoutDoesNotCreateASuccessfulSession", async () => {
  const api = fixture(async (config) => {
    assert.equal(config.url, "/auth/google");
    assert.equal(config.timeout, 20_000);
    throw new axios.AxiosError("Timed out", "ECONNABORTED", config);
  });
  const version = api.getAuthSessionVersion();
  await assert.rejects(api.authApi.loginWithGoogle("synthetic-credential"));
  assert.equal(api.getAuthSessionVersion(), version);
  assert.equal(api.getAccessToken(), null);
});

test("PasswordSignIn_TimeoutDoesNotCreateASuccessfulSession", async () => {
  const api = fixture(async (config) => {
    assert.equal(config.url, "/auth/login");
    assert.equal(config.timeout, 20_000);
    throw new axios.AxiosError("Timed out", "ECONNABORTED", config);
  });
  const version = api.getAuthSessionVersion();
  await assert.rejects(
    api.authApi.loginWithCredentials("user@example.test", "synthetic-password"),
  );
  assert.equal(api.getAuthSessionVersion(), version);
  assert.equal(api.getAccessToken(), null);
});

test("Refresh_TimeoutIsBoundedAndNotRetriedAfterErrorNormalization", async () => {
  let requests = 0;
  const api = fixture(async (config) => {
    requests++;
    assert.equal(config.timeout, 10_000);
    throw new axios.AxiosError("Timed out", "ECONNABORTED", config);
  });
  await assert.rejects(api.refreshSession(), (error) => {
    assert.equal(error.name, "ApiError");
    assert.equal(api.isTransientError(error), true);
    return true;
  });
  assert.equal(requests, 1);
});

test("Refresh_CancelledRequestStaysTransientAndIsNotRetried", async () => {
  let requests = 0;
  const api = fixture(async () => {
    requests++;
    throw new axios.CanceledError();
  });
  await assert.rejects(api.refreshSession(), (error) => {
    assert.equal(error.code, "CANCELLED");
    assert.equal(api.isTransientError(error), true);
    return true;
  });
  assert.equal(requests, 1);
});

test("Refresh_CookieRotationRetryStillRecoversAValidSession", async () => {
  let requests = 0;
  const api = fixture(async (config) => ({
    data:
      ++requests === 1
        ? { isAuthenticated: false }
        : { isAuthenticated: true, accessToken: "synthetic-test-token" },
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  }));
  assert.equal((await api.refreshSession()).isAuthenticated, true);
  assert.equal(requests, 2);
});

test("Refresh_MissingSessionStopsAfterOneCookieRotationRetry", async () => {
  let requests = 0;
  const api = fixture(async (config) => ({
    data: { isAuthenticated: false },
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  }));
  api.default.interceptors.request.use((config) => {
    requests++;
    return config;
  });
  await assert.rejects(api.refreshSession(), /Session could not be restored/);
  assert.equal(requests, 2);
});

test("RefreshAccessToken_ConcurrentCallsShareOneRefreshRequest", async () => {
  let requests = 0;
  const api = fixture(async (config) => {
    requests++;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return {
      data: { isAuthenticated: true, accessToken: "synthetic-test-token" },
      status: 200,
      statusText: "OK",
      headers: {},
      config,
    };
  });
  const [first, second] = await Promise.all([
    api.refreshAccessToken(),
    api.refreshAccessToken(),
  ]);
  assert.equal(requests, 1);
  assert.equal(first, second);
  assert.equal(first.accessToken, "synthetic-test-token");
  assert.equal(api.getAccessToken(), "synthetic-test-token");
});
