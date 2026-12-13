import assert from "node:assert/strict";
import { after, test } from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

/**
 * Drift guard for the audit-trail labels. Every audit action / entity type the
 * backend can emit must resolve to a label in the UI action map, the filter
 * groups and both locale files. The backend export labels have their own guard
 * (AuditActionLabelCoverageTests in Helix.UnitTests).
 */

const root = fileURLToPath(new URL("..", import.meta.url));
const backendApplication = fileURLToPath(
  new URL("../../backend/src/Helix.Application", import.meta.url),
);
const vite = await createServer({
  root,
  cacheDir: fileURLToPath(
    new URL("../artifacts/audit-labels-unit/.vite", import.meta.url),
  ),
  configFile: false,
  appType: "custom",
  logLevel: "silent",
  resolve: {
    alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  },
  server: { middlewareMode: true, hmr: false, watch: null },
});
after(() => vite.close());

const display = await vite.ssrLoadModule(
  "/src/features/admin/utils/auditDisplay.ts",
);
const adminTypes = await vite.ssrLoadModule(
  "/src/features/admin/types/index.ts",
);
const readLocale = async (name) =>
  JSON.parse(
    await readFile(
      new URL(`../src/shared/i18n/locales/${name}.json`, import.meta.url),
      "utf8",
    ),
  );
const locales = { vi: await readLocale("vi"), en: await readLocale("en") };

async function listCsFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === "bin" || entry.name === "obj") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await listCsFiles(full)));
    else if (entry.name.endsWith(".cs")) files.push(full);
  }
  return files;
}

/** String literals on the right-hand side of `<member> => ...;` (handles ternaries). */
function extractLiterals(source, member) {
  const found = [];
  const pattern = new RegExp(`\\b${member}\\s*=>\\s*([^;]+);`, "g");
  for (const match of source.matchAll(pattern)) {
    for (const literal of match[1].matchAll(/"([^"]+)"/g)) {
      found.push(literal[1]);
    }
  }
  return found;
}

const sources = await Promise.all(
  (await listCsFiles(backendApplication)).map((file) => readFile(file, "utf8")),
);
const exportHandler = await readFile(
  join(
    backendApplication,
    "Features/Audit/Queries/ExportAuditLogs/ExportAuditLogsQueryHandler.cs",
  ),
  "utf8",
);

// "Audit.Exported"/"AuditExport" are written by hand in ExportAuditLogsQueryHandler
// (not through IAuditableCommand), so they are added explicitly after verifying
// the handler still emits them.
assert.ok(
  exportHandler.includes('Action = "Audit.Exported"'),
  "ExportAuditLogsQueryHandler no longer writes Audit.Exported; update this guard.",
);
assert.ok(
  exportHandler.includes('EntityType = "AuditExport"'),
  "ExportAuditLogsQueryHandler no longer writes AuditExport; update this guard.",
);

// "Audit.Archived"/"AuditArchive" are written by hand in AuditLogArchiveWorker
// (a background worker, not an IAuditableCommand).
const archiveWorker = await readFile(
  join(
    backendApplication,
    "../Helix.Infrastructure/Services/AuditLogArchiveWorker.cs",
  ),
  "utf8",
);
assert.ok(
  archiveWorker.includes('Action = "Audit.Archived"'),
  "AuditLogArchiveWorker no longer writes Audit.Archived; update this guard.",
);
assert.ok(
  archiveWorker.includes('EntityType = "AuditArchive"'),
  "AuditLogArchiveWorker no longer writes AuditArchive; update this guard.",
);

// The Auth handlers write sign-in/security rows by hand (they must not be
// IAuditableCommand, or every successful sign-in would be logged), so verify each
// handler still emits its action before adding it explicitly.
const authHandlers = [
  [
    "Features/Auth/Commands/Login/LoginCommandHandler.cs",
    ["LoginFailed", "AccountLocked", "LoginSucceeded"],
  ],
  [
    "Features/Auth/Commands/GoogleLogin/GoogleLoginCommandHandler.cs",
    ["LoginSucceeded"],
  ],
  [
    "Features/Auth/Commands/RefreshSession/RefreshSessionCommandHandler.cs",
    ["RefreshTokenReuseDetected"],
  ],
  [
    "Features/Auth/Commands/ResetPassword/ResetPasswordCommandHandler.cs",
    ["PasswordReset"],
  ],
  [
    "Features/Auth/Commands/SetupPassword/SetupPasswordCommandHandler.cs",
    ["AccountActivated"],
  ],
];
const authAuditLog = await readFile(
  join(backendApplication, "Features/Auth/Common/AuthAuditLog.cs"),
  "utf8",
);
const authActions = {
  LoginFailed: "Auth.LoginFailed",
  LoginSucceeded: "Auth.LoginSucceeded",
  RefreshTokenReuseDetected: "Auth.RefreshTokenReuse",
  AccountLocked: "Auth.AccountLocked",
  PasswordReset: "Auth.PasswordReset",
  AccountActivated: "Account.Activated",
};
for (const [file, members] of authHandlers) {
  const handler = await readFile(join(backendApplication, file), "utf8");
  for (const member of members) {
    assert.ok(
      handler.includes(`AuthAuditLog.${member}`),
      `${file} no longer writes AuthAuditLog.${member}; update this guard.`,
    );
    assert.ok(
      authAuditLog.includes(`${member} = "${authActions[member]}"`),
      `AuthAuditLog.${member} no longer equals ${authActions[member]}; update this guard.`,
    );
  }
}

const emittedActions = new Set([
  "Audit.Exported",
  "Audit.Archived",
  ...Object.values(authActions),
]);
const emittedEntities = new Set(["AuditExport", "AuditArchive"]);
for (const source of sources) {
  for (const action of extractLiterals(source, "AuditAction")) {
    if (action.includes("{Kind}")) {
      emittedActions.add(action.replace("{Kind}", "Program"));
      emittedActions.add(action.replace("{Kind}", "Course"));
      emittedActions.add(action.replace("{Kind}", "Class"));
    } else {
      emittedActions.add(action);
    }
  }
  for (const entity of extractLiterals(source, "AuditEntityType")) {
    if (entity.includes("{Kind}")) {
      emittedEntities.add(entity.replace("{Kind}", "Program"));
      emittedEntities.add(entity.replace("{Kind}", "Course"));
      emittedEntities.add(entity.replace("{Kind}", "Class"));
    } else {
      emittedEntities.add(entity);
    }
  }
}

// Labels kept for rows written by code paths that no longer emit them.
const LEGACY_ACTIONS = [
  "Attendance.LegacyReviewRequired",
  "HopeSchoolReport.SharingChanged",
  "StudentImport.Approved",
  "StudentImport.Rejected",
  "StudentImport.EnrolledToClass",
  "User.GoogleUnlinked",
];
const LEGACY_ENTITIES = ["UserBatch"];

function localeText(locale, namespacedKey) {
  // "audit.actions.userCreated" lives under admin.audit.actions.userCreated.
  return namespacedKey
    .split(".")
    .reduce((node, part) => node?.[part], locales[locale].admin);
}

function assertLocaleText(label, key) {
  for (const locale of ["vi", "en"]) {
    const text = localeText(locale, key);
    assert.equal(
      typeof text === "string" && text.trim().length > 0,
      true,
      `${label}: missing non-empty ${locale}.json text at admin.${key}`,
    );
  }
}

test("the backend source scan finds the known audit actions", () => {
  // Sanity check so a broken regex or moved folder cannot make the guards vacuous.
  for (const action of [
    "User.Created",
    "Account.PasswordChanged",
    "Assessment.Deleted",
    "Session.Cancelled",
    "Session.Completed",
    "Audit.Exported",
    "Audit.Archived",
    "Audit.ArchiveDownloaded",
    "Auth.LoginFailed",
    "Auth.AccountLocked",
    "Auth.PasswordReset",
    "Account.Activated",
  ]) {
    assert.ok(emittedActions.has(action), `scan missed ${action}`);
  }
  assert.ok(
    emittedActions.size >= 60,
    `only ${emittedActions.size} actions found`,
  );
  for (const entity of [
    "User",
    "Assessment",
    "BulkImportRequest",
    "AuditExport",
    "AuditArchive",
  ]) {
    assert.ok(emittedEntities.has(entity), `scan missed entity ${entity}`);
  }
});

test("every emitted audit action has a key, one filter group and vi/en text", () => {
  const groups = adminTypes.AUDIT_ACTION_GROUPS;
  const problems = [];
  for (const action of [...emittedActions].sort()) {
    const key = display.AUDIT_ACTION_KEYS[action];
    if (!key) {
      problems.push(`${action}: missing in AUDIT_ACTION_KEYS`);
      continue;
    }
    const groupCount = groups.filter((group) =>
      group.actions.includes(action),
    ).length;
    if (groupCount !== 1) {
      problems.push(
        `${action}: appears in ${groupCount} AUDIT_ACTION_GROUPS groups (expected 1)`,
      );
    }
    try {
      assertLocaleText(action, key);
    } catch (error) {
      problems.push(error.message);
    }
  }
  assert.deepEqual(problems, []);
});

test("legacy audit actions keep their labels for historical rows", () => {
  for (const action of LEGACY_ACTIONS) {
    const key = display.AUDIT_ACTION_KEYS[action];
    assert.ok(key, `${action}: missing in AUDIT_ACTION_KEYS`);
    assertLocaleText(action, key);
    assert.ok(
      display.AUDIT_ACTION_LABELS[action],
      `${action}: no fallback label`,
    );
  }
});

test("the English fallback map stays in sync with en.json", () => {
  const drift = [];
  for (const [action, key] of Object.entries(display.AUDIT_ACTION_KEYS)) {
    const en = localeText("en", key);
    if (display.AUDIT_ACTION_LABELS[action] !== en) {
      drift.push(
        `${action}: AUDIT_ACTION_LABELS=${JSON.stringify(display.AUDIT_ACTION_LABELS[action])} en.json=${JSON.stringify(en)}`,
      );
    }
  }
  for (const [entity, key] of Object.entries(display.AUDIT_ENTITY_KEYS)) {
    const en = localeText("en", key);
    if (display.AUDIT_ENTITY_LABELS[entity] !== en) {
      drift.push(
        `${entity}: AUDIT_ENTITY_LABELS=${JSON.stringify(display.AUDIT_ENTITY_LABELS[entity])} en.json=${JSON.stringify(en)}`,
      );
    }
  }
  assert.deepEqual(drift, []);
});

test("filter groups only list actions that have a key", () => {
  const seen = new Set();
  for (const group of adminTypes.AUDIT_ACTION_GROUPS) {
    for (const action of group.actions) {
      assert.ok(
        display.AUDIT_ACTION_KEYS[action],
        `${action} is in a filter group but has no AUDIT_ACTION_KEYS entry`,
      );
      assert.equal(
        seen.has(action),
        false,
        `${action} is listed in two groups`,
      );
      seen.add(action);
    }
  }
  assert.deepEqual(adminTypes.AUDIT_ACTIONS, [...seen]);
});

test("every emitted audit entity type has a key and vi/en text", () => {
  const problems = [];
  for (const entity of [...emittedEntities].sort()) {
    const key = display.AUDIT_ENTITY_KEYS[entity];
    if (!key) {
      problems.push(`${entity}: missing in AUDIT_ENTITY_KEYS`);
      continue;
    }
    try {
      assertLocaleText(entity, key);
    } catch (error) {
      problems.push(error.message);
    }
  }
  assert.deepEqual(problems, []);
});

test("legacy audit entity types keep their labels for historical rows", () => {
  for (const entity of LEGACY_ENTITIES) {
    const key = display.AUDIT_ENTITY_KEYS[entity];
    assert.ok(key, `${entity}: missing in AUDIT_ENTITY_KEYS`);
    assertLocaleText(entity, key);
  }
});

test("backend export labels equal the vi.json action texts", async () => {
  const source = await readFile(
    join(backendApplication, "Features/Audit/AuditActionLabels.cs"),
    "utf8",
  );
  // Only the action dictionary: stop before the entity dictionary.
  const actionBlock = source.split("EntityLabels")[0];
  const backend = new Map();
  for (const match of actionBlock.matchAll(/\["([^"]+)"\]\s*=\s*"([^"]*)"/g)) {
    backend.set(match[1], match[2]);
  }
  assert.ok(backend.size >= 60, `only ${backend.size} backend labels parsed`);

  const problems = [];
  for (const [code, key] of Object.entries(display.AUDIT_ACTION_KEYS)) {
    if (!backend.has(code)) {
      problems.push(`${code}: missing in backend AuditActionLabels`);
      continue;
    }
    const vi = localeText("vi", key);
    if (backend.get(code) !== vi) {
      problems.push(
        `${code}: backend=${JSON.stringify(backend.get(code))} vi.json=${JSON.stringify(vi)}`,
      );
    }
  }
  for (const code of backend.keys()) {
    if (!display.AUDIT_ACTION_KEYS[code]) {
      problems.push(`${code}: in backend but missing in AUDIT_ACTION_KEYS`);
    }
  }
  assert.deepEqual(problems, []);
});
