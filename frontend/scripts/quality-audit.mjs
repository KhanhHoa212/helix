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
  "features/auth/pendingLogout.ts",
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
          (sessionTransportFiles.has(relative) ||
            relative ===
              "features/student/ai-practice/components/AiRoleplayWorkspace.tsx" ||
            relative ===
              "features/student/ai-practice/hooks/useVoiceRecorder.ts" ||
            // An unfinished listening quiz is kept only in the student's browser so they can continue it; quizzes
            // are written fresh per start and never saved on the server, and grading uses the server's answer key.
            relative ===
              "features/student/ai-practice/components/listening/listeningProgress.ts" ||
            // Whether the student keeps the video script following along or hidden is a per-device UI preference.
            relative ===
              "features/student/ai-practice/components/listening/listeningScript.ts" ||
            // How many self-study questions this student likes per session: a per-device preference, read with a default
            // when missing. The server validates the size on every start.
            relative === "features/student/self-study/sessionSize.ts")
        ) &&
        // Language autonyms and bilingual educational practice data are intentionally invariant; all other rules still apply.
        !(
          rule.name === "vietnamese-copy" &&
          (relative === "components/common/LanguageSelector.tsx" ||
            relative ===
              "features/student/ai-practice/data/listeningLessons.ts" ||
            relative ===
              "features/student/ai-practice/data/scenarios.ts")
        ),
    ),
  );
}

// Untranslated English sitting in JSX text. These files already carry some and are
// grandfathered so the build stays green; the rule still blocks it anywhere else, so the
// backlog can only shrink. Delete a path here once its copy moves into the locale files.
const untranslatedCopyBacklog = new Set([
  "components/common/AnswerQuestion.tsx",
  "components/common/ImportWizard/ImportDropZone.tsx",
  "components/common/PrivateAudioPlayer.tsx",
  "features/auth/AuthContext.tsx",
  "features/auth/pages/LoginPage.tsx",
  "features/coordinator/assessments/components/CatalogEntryPreview.tsx",
  "features/coordinator/assessments/components/CatalogEntryRow.tsx",
  "features/coordinator/assessments/components/InlineDetailLabelEditor.tsx",
  "features/coordinator/assessments/components/ItemAndSetEditorDrawer.tsx",
  "features/coordinator/assessments/components/StimulusAndQuestionViewer.tsx",
  "features/coordinator/assessments/editor/CatalogAuthoringForm.tsx",
  "features/exercises/components/AiFeedbackPanel.tsx",
  "features/exercises/components/EditFeedbackModal.tsx",
  "features/exercises/components/FeedbackHistoryModal.tsx",
  "features/mentor/components/ExerciseAudioControl.tsx",
  "features/mentor/components/MentorEssayGradingPanel.tsx",
  "features/mentor/pages/ExerciseEditorPage.tsx",
  "features/notifications/components/NotificationDetailModal.tsx",
  "features/student/ai-practice/components/AiRoleplayWorkspace.tsx",
  "features/student/ai-practice/components/AiSessionDetailModal.tsx",
  "features/student/ai-practice/components/AiSessionHistoryView.tsx",
  "features/student/ai-practice/components/AiSessionReportView.tsx",
  "features/student/ai-practice/components/AiSpeakingHeader.tsx",
  "features/student/ai-practice/components/AiTopicLobby.tsx",
  "features/student/ai-practice/components/AiVoiceCallView.tsx",
  "features/student/components/PostSubmissionFeedback.tsx",
  "features/student/components/StudentAttendanceReport.tsx",
  "features/student/pages/AssignmentDetailPage.tsx",
  "features/student/pages/ExercisePage.tsx",
  "features/student/pages/GradeFeedbackPage.tsx",
  "features/student/pages/MyCoursesPage.tsx",
  "features/student/pages/StudentGradesPage.tsx",
  "features/student/pond/PondPanels.tsx",
]);
const untranslatedCopyRule = {
  name: "untranslated-copy",
  pattern: />\s*[A-Z][A-Za-z][A-Za-z ,.'&:?!/-]{4,}\s*</,
};
for (const file of sourceFiles.filter((file) => file.endsWith(".tsx"))) {
  const relative = path.relative(sourceRoot, file).replaceAll("\\", "/");
  if (untranslatedCopyBacklog.has(relative)) continue;
  const content = (await fs.readFile(file, "utf8"))
    .split(/\r?\n/)
    .filter((line) => !line.includes("className"))
    .join("\n");
  scan(file, content, [untranslatedCopyRule]);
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
          "untranslated English copy in new files",
        ],
      },
      null,
      2,
    ),
  );
}
