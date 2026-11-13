import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const sourceRoot = path.join(root, "src");
const docsRoot = path.join(root, "docs");
const findings = [];

async function collectFiles(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const target = path.join(directory, entry.name);
      return entry.isDirectory() ? collectFiles(target) : [target];
    }),
  );
  return nested.flat();
}

function report(file, lineNumber, rule, excerpt) {
  findings.push({
    file: path.relative(root, file).replaceAll("\\", "/"),
    line: lineNumber,
    rule,
    excerpt: excerpt.trim().slice(0, 180),
  });
}

function scan(file, content, rules) {
  content.split(/\r?\n/).forEach((line, index) => {
    rules.forEach(({ name, pattern }) => {
      pattern.lastIndex = 0;
      if (pattern.test(line)) report(file, index + 1, name, line);
    });
  });
}

const sourceFiles = (await collectFiles(sourceRoot)).filter((file) =>
  /\.(?:js|jsx|ts|tsx|css)$/.test(file),
);
const documentationFiles = (await collectFiles(docsRoot)).filter((file) =>
  file.endsWith(".md"),
);

const generalRules = [
  {
    name: "browser-native-dialog",
    pattern: /\b(?:alert|confirm|prompt)\s*\(/,
  },
  { name: "business-local-storage", pattern: /\blocalStorage\b/ },
  { name: "mock-runtime", pattern: /\b(?:mockData|useStore)\b/ },
  {
    name: "numeric-business-status",
    pattern:
      /(?:\bstatus\b\s*(?:===|!==)\s*[01]\b|\b[01]\b\s*(?:===|!==)\s*[^;]*\bstatus\b)/i,
  },
  {
    name: "mojibake",
    pattern: /(?:Ã|Â|á»|Ä|Æ|â€|ï¿½|�)/,
  },
  {
    name: "vietnamese-copy",
    pattern:
      /[ăâđêôơưĂÂĐÊÔƠƯáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/,
  },
];

// Auth session metadata (user id + role, never tokens) and UI-only preferences
// are cross-tab/layout state, never business data.
const sessionTransportFiles = new Set([
  "features/auth/sessionChannel.ts",
  "shared/i18n/preferences.ts",
  "shared/ui/layoutPreferences.ts",
]);

for (const file of [...sourceFiles, ...documentationFiles]) {
  const relative = path.relative(sourceRoot, file).replaceAll("\\", "/");
  scan(
    file,
    await fs.readFile(file, "utf8"),
    generalRules.filter(
      (rule) =>
        !(
          rule.name === "business-local-storage" &&
          sessionTransportFiles.has(relative)
        ) &&
        // Language autonyms are intentionally invariant; all other rules still apply.
        !(
          rule.name === "vietnamese-copy" &&
          relative === "components/common/LanguageSelector.tsx"
        ),
    ),
  );
}

const userInterfaceRules = [
  {
    name: "infrastructure-copy",
    pattern: /\b(?:R2|S3|bucket|presigned(?: URL)?)\b/i,
  },
];
for (const file of [...sourceFiles, ...documentationFiles].filter((file) =>
  /\.(?:jsx|tsx|css|md)$/.test(file),
)) {
  scan(file, await fs.readFile(file, "utf8"), userInterfaceRules);
}

for (const file of sourceFiles.filter((file) =>
  /\.(?:js|jsx|ts|tsx)$/.test(file),
)) {
  const relative = path.relative(sourceRoot, file).replaceAll("\\", "/");
  if (["shared/api/client.ts", "shared/api/apiError.ts"].includes(relative))
    continue;
  scan(file, await fs.readFile(file, "utf8"), [
    {
      name: "direct-http-client-use",
      pattern: /(?:from\s+["']axios["']|\baxios\s*\.)/,
    },
  ]);
}

if (findings.length) {
  console.error(JSON.stringify({ findings }, null, 2));
  process.exitCode = 1;
} else {
  console.log(
    JSON.stringify(
      {
        status: "clean",
        scannedFiles: sourceFiles.length + documentationFiles.length,
        checks: [
          "browser-native dialogs",
          "business localStorage",
          "runtime mocks",
          "numeric business statuses",
          "Vietnamese and mojibake text",
          "infrastructure terminology in user-facing files",
          "direct Axios usage outside the shared API client",
        ],
      },
      null,
      2,
    ),
  );
}
