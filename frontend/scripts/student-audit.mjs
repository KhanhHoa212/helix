import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FRONTEND_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const REPO_ROOT = path.resolve(FRONTEND_ROOT, "..");

const FORBIDDEN_ROLE_UI_IMPORT_RE =
  /from\s+["']@\/features\/(?:admin|coordinator|mentor|hope-school)\/(?:pages|components|hooks)\//;
const CROSS_ROLE_API_IMPORT_RE =
  /from\s+["']@\/features\/(?:admin|coordinator|mentor|hope-school)\//;
const NATIVE_DIALOG_RE = /\b(?:alert|confirm|prompt)\s*\(/;
const MOJIBAKE_RE = /(?:Ã|Â|á»|Ä|Æ|â€|ï¿½|\uFFFD)/;
const NEON_GLOW_RE = /(?:drop-shadow|shadow)-\[0_0_[0-9]+px/;

function hasPath(obj, dotKey) {
  if (!obj || typeof obj !== "object") return false;
  const parts = dotKey.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (cur && typeof cur === "object" && Object.hasOwn(cur, part)) {
      cur = cur[part];
      continue;
    }
    // Support i18next plural suffixes on the leaf segment (_one / _other / _zero)
    if (
      i === parts.length - 1 &&
      cur &&
      typeof cur === "object" &&
      (Object.hasOwn(cur, `${part}_one`) ||
        Object.hasOwn(cur, `${part}_other`) ||
        Object.hasOwn(cur, `${part}_zero`))
    ) {
      return true;
    }
    return false;
  }
  return cur !== undefined;
}

export function resolveI18nKeyPresence(localeRoot, namespaces, defaultNs, rawKey) {
  if (!rawKey || rawKey.includes("${") || rawKey.endsWith(".")) {
    return true;
  }

  if (rawKey.includes(":")) {
    const [ns, ...rest] = rawKey.split(":");
    const subKey = rest.join(".");
    return Boolean(localeRoot[ns] && hasPath(localeRoot[ns], subKey));
  }

  if (defaultNs && localeRoot[defaultNs] && hasPath(localeRoot[defaultNs], rawKey)) {
    return true;
  }

  // Matches useTranslation() scanning all bundled namespaces in config.ts
  return namespaces.some(
    (ns) => localeRoot[ns] && hasPath(localeRoot[ns], rawKey),
  );
}

/**
 * Scans a single student feature file for Clean UI, accessibility, i18n, and architecture findings.
 */
export function auditStudentFile({
  relativePath,
  content,
  enLocale,
  viLocale,
  namespaces,
}) {
  const errors = [];
  const warnings = [];
  const lines = content.split(/\r?\n/);

  const nsMatch = content.match(/useTranslation\(\s*["']([^"']+)["']\s*\)/);
  const defaultNs = nsMatch ? nsMatch[1] : null;

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    if (FORBIDDEN_ROLE_UI_IMPORT_RE.test(line)) {
      errors.push({
        file: relativePath,
        line: lineNo,
        rule: "cross-role-ui-import",
        message: "Student feature imports UI directly from another role portal.",
      });
    } else if (CROSS_ROLE_API_IMPORT_RE.test(line)) {
      warnings.push({
        file: relativePath,
        line: lineNo,
        rule: "cross-role-api-coupling",
        message: "Student feature imports API/types from another role directory.",
      });
    }
    if (NATIVE_DIALOG_RE.test(line)) {
      errors.push({
        file: relativePath,
        line: lineNo,
        rule: "browser-native-dialog",
        message: "Use shared Modal/Dialog instead of alert/confirm/prompt.",
      });
    }
    if (MOJIBAKE_RE.test(line)) {
      errors.push({
        file: relativePath,
        line: lineNo,
        rule: "mojibake",
        message: "Broken UTF-8 encoding detected.",
      });
    }

    if (
      (relativePath.includes("dictation-practice") ||
        relativePath.includes("pond")) &&
      NEON_GLOW_RE.test(line)
    ) {
      warnings.push({
        file: relativePath,
        line: lineNo,
        rule: "clean-ui-neon-glow",
        message: "Heavy AI-style neon glow utility; prefer clean layered surface.",
      });
    }

    if (
      (relativePath.endsWith("PondLeaderboardPage.tsx") ||
        relativePath.endsWith("PondPanels.tsx")) &&
      (/\bmax-w-(?:2xl|4xl)\b/.test(line) ||
        /\b(?:bg-white(?!\/)|border-slate-100)\b/.test(line))
    ) {
      warnings.push({
        file: relativePath,
        line: lineNo,
        rule: "leaderboard-layout-or-theme",
        message: "Leaderboard uses narrow width or hardcoded light card surface.",
      });
    }
  });

  // Check static t("...") calls for EN/VI parity (skip single-word dynamic prefixes)
  const keyMatches = content.matchAll(/\bt\(\s*["']([a-zA-Z0-9_.:-]+)["']/g);
  for (const match of keyMatches) {
    const rawKey = match[1];
    if (!rawKey.includes(".") && !rawKey.includes(":")) continue;

    const inEn = resolveI18nKeyPresence(enLocale, namespaces, defaultNs, rawKey);
    const inVi = resolveI18nKeyPresence(viLocale, namespaces, defaultNs, rawKey);
    if (!inEn || !inVi) {
      const missingIn = [!inEn && "en.json", !inVi && "vi.json"]
        .filter(Boolean)
        .join(", ");
      warnings.push({
        file: relativePath,
        line: 1,
        rule: "i18n-missing-key",
        message: `Key "${rawKey}" missing in ${missingIn}.`,
      });
    }
  }

  return { errors, warnings };
}

async function collectFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? collectFiles(full) : [full];
    }),
  );
  return nested.flat();
}

export async function runStudentAudit({
  frontendRoot = FRONTEND_ROOT,
  repoRoot = REPO_ROOT,
} = {}) {
  const srcRoot = path.join(frontendRoot, "src");
  const studentRoot = path.join(srcRoot, "features", "student");
  const appPath = path.join(srcRoot, "app", "App.tsx");
  const enPath = path.join(srcRoot, "shared", "i18n", "locales", "en.json");
  const viPath = path.join(srcRoot, "shared", "i18n", "locales", "vi.json");
  const configPath = path.join(srcRoot, "shared", "i18n", "config.ts");

  const [enRaw, viRaw, configRaw, appRaw, allFiles] = await Promise.all([
    fs.readFile(enPath, "utf8"),
    fs.readFile(viPath, "utf8"),
    fs.readFile(configPath, "utf8"),
    fs.readFile(appPath, "utf8"),
    collectFiles(studentRoot),
  ]);

  const enLocale = JSON.parse(enRaw);
  const viLocale = JSON.parse(viRaw);
  const nsBlock = configRaw.match(/export const namespaces = \[([\s\S]*?)\]/);
  const namespaces = nsBlock
    ? Array.from(nsBlock[1].matchAll(/["']([^"']+)["']/g), (m) => m[1])
    : Object.keys(enLocale);

  const studentFiles = allFiles.filter((f) => /\.(?:ts|tsx|css)$/.test(f));
  const errors = [];
  const warnings = [];

  for (const file of studentFiles) {
    const content = await fs.readFile(file, "utf8");
    const relativePath = path.relative(srcRoot, file).replaceAll("\\", "/");
    const res = auditStudentFile({
      relativePath,
      content,
      enLocale,
      viLocale,
      namespaces,
    });
    errors.push(...res.errors);
    warnings.push(...res.warnings);
  }

  // Verify all lazy imports targeting features/student in App.tsx resolve cleanly
  const studentImports = Array.from(
    appRaw.matchAll(/import\(\s*["']@\/(features\/student\/[^"']+)["']\s*\)/g),
    (m) => m[1],
  );
  for (const relImport of studentImports) {
    const candidates = [
      path.join(srcRoot, `${relImport}.tsx`),
      path.join(srcRoot, `${relImport}.ts`),
      path.join(srcRoot, relImport, "index.tsx"),
    ];
    const checks = await Promise.all(
      candidates.map((c) =>
        fs
          .access(c)
          .then(() => true)
          .catch(() => false),
      ),
    );
    if (!checks.some(Boolean)) {
      errors.push({
        file: "app/App.tsx",
        line: 1,
        rule: "broken-student-route-import",
        message: `Lazy route target "@/${relImport}" does not exist.`,
      });
    }
  }

  // Check student routes declared in App.tsx
  const studentRoutes = Array.from(
    appRaw.matchAll(/path=["'](\/student[^"']*)["']/g),
    (m) => m[1],
  );

  // Summarize curated + personal dictation decks if available
  const curatedPath = path.join(
    repoRoot,
    "backend",
    "src",
    "Helix.Infrastructure",
    "Resources",
    "DictationPractice",
    "CuratedDictationDecks.json",
  );
  const personalPath = path.join(
    repoRoot,
    "backend",
    "src",
    "Helix.Infrastructure",
    "Resources",
    "DictationPractice",
    "PersonalStarterDecks.json",
  );

  let curatedSummary = { decks: 0, items: 0 };
  let personalSummary = { decks: 0, items: 0 };

  try {
    const curated = JSON.parse(await fs.readFile(curatedPath, "utf8"));
    curatedSummary = {
      decks: curated.length,
      items: curated.reduce((s, d) => s + (d.items?.length ?? 0), 0),
    };
  } catch {
    // Ignore when run in frontend-only container
  }

  try {
    const personal = JSON.parse(await fs.readFile(personalPath, "utf8"));
    personalSummary = {
      decks: personal.length,
      items: personal.reduce((s, d) => s + (d.items?.length ?? 0), 0),
    };
  } catch {
    // Optional personal packs file
  }

  return {
    filesScanned: studentFiles.length,
    studentRoutesCount: studentRoutes.length,
    studentImportsVerified: studentImports.length,
    curatedSummary,
    personalSummary,
    errors,
    warnings,
  };
}

async function main() {
  const strict = process.argv.includes("--strict");
  const report = await runStudentAudit();

  console.log("=== HELIX Student Portal Audit ===");
  console.log(
    `Files scanned: ${report.filesScanned} | Routes: ${report.studentRoutesCount} | Lazy imports verified: ${report.studentImportsVerified}`,
  );
  console.log(
    `Question data: ${report.curatedSummary.decks} curated decks (${report.curatedSummary.items} items), ${report.personalSummary.decks} personal starter decks (${report.personalSummary.items} items)`,
  );
  console.log(
    `Errors: ${report.errors.length} | Clean UI / i18n Warnings: ${report.warnings.length}`,
  );

  if (report.errors.length > 0) {
    console.error("\nErrors:");
    report.errors.forEach((e) =>
      console.error(`  [ERR] ${e.file}:${e.line} (${e.rule}) ${e.message}`),
    );
  }

  if (report.warnings.length > 0) {
    const byRule = {};
    for (const w of report.warnings) {
      byRule[w.rule] = (byRule[w.rule] ?? 0) + 1;
    }
    console.log("\nClean UI / Quality Backlog Summary:", byRule);
    report.warnings
      .slice(0, 20)
      .forEach((w) =>
        console.log(`  [WARN] ${w.file}:${w.line} (${w.rule}) ${w.message}`),
      );
  }

  if (report.errors.length > 0 || (strict && report.warnings.length > 0)) {
    process.exitCode = 1;
  }
}

const isDirectEntry =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectEntry) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
