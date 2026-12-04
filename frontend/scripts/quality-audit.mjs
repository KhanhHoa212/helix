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
            relative === "features/student/ai-practice/data/scenarios.ts")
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

// Banned decorative AI-slop icons (Sparkles, Wand2, WandSparkles). Existing untouched files
// are grandfathered so the build stays green; all new screens and refactored pages must use
// meaningful domain icons (Compass, Target, BookOpen, Award, Layers, etc.) instead.
const aiSlopIconBacklog = new Set([
  "features/admin/components/monitoring/WorkerAndAiHealth.tsx",
  "features/admin/components/UserFormModal.tsx",
  "features/class-assistant/components/ClassAssistantDock.tsx",
  "features/exercises/components/ExerciseAiFeedbackListView.tsx",
  "features/exercises/components/FeedbackHistoryModal.tsx",
  "features/mentor/components/AssignmentCard.tsx",
  "features/mentor/components/AssignmentFormDialog.tsx",
  "features/mentor/components/ExercisePreviewModal.tsx",
  "features/mentor/components/MentorEssayGradingPanel.tsx",
  "features/mentor/components/MentorWritingReviewView.tsx",
  "features/mentor/pages/ExerciseEditorPage.tsx",
  "features/student/ai-practice/components/AiContextPopover.tsx",
  "features/student/ai-practice/components/AiSessionReportView.tsx",
  "features/student/ai-practice/components/AiTopicLobby.tsx",
  "features/student/ai-practice/components/AiVoiceCallView.tsx",
  "features/student/ai-practice/components/CallTranscriptDrawer.tsx",
  "features/student/components/PostSubmissionFeedback.tsx",
  "features/student/dictation-practice/components/CustomGrammarDeckModal.tsx",
  "features/student/dictation-practice/components/GameVictoryModal.tsx",
  "features/student/dictation-practice/components/WordShooterArena.tsx",
  "features/student/pages/SessionsPage.tsx",
  "features/student/placement/components/AdaptivePlacementEntry.tsx",
  "features/student/vocab/VocabHubPage.tsx",
  "layouts/AuthLayout.tsx",
]);
const aiSlopIconRule = {
  name: "ai-slop-icon",
  pattern: /\b(?:Sparkles|Wand2|WandSparkles)\b/,
};
for (const file of sourceFiles.filter((file) => /\.(?:ts|tsx)$/.test(file))) {
  const relative = path.relative(sourceRoot, file).replaceAll("\\", "/");
  if (aiSlopIconBacklog.has(relative)) continue;
  scan(file, await fs.readFile(file, "utf8"), [aiSlopIconRule]);
}

// 4-theme compatibility check (light, paper, dusk, lagoon):
// Every light-only Tailwind utility class (pastel/white backgrounds, gradient stops, borders,
// dividers, rings, or dark text hues) must either have a dark-theme mapping in
// src/styles/themes.css or use semantic tokens / theme-aware classes (e.g. ocean-hero-*).
const themesCssPath = path.join(sourceRoot, "styles", "themes.css");
const themesCss = await fs.readFile(themesCssPath, "utf8");
const darkSectionIndex = themesCss.indexOf("2. Ocean Dusk");
const darkThemeSection =
  darkSectionIndex >= 0 ? themesCss.slice(darkSectionIndex) : themesCss;
const themeTokenPattern =
  /\b((?:hover:|focus:|group-hover:|disabled:)?(?:bg|from|via|to|border|text|ring|divide)-(?:white|slate-(?:50|100|200|300|400|500|600|700|800|900|950)|(?:sky|blue|indigo|violet|purple|emerald|green|teal|cyan|amber|yellow|orange|rose|red|pink)-(?:50|100|200|300|600|700|800|900|950))(?:\/\d+)?)\b/g;
const lightBgPattern =
  /^(?:hover:|group-hover:|disabled:)?(?:bg|from|via|to)-(?:white|(?:slate|sky|blue|indigo|violet|purple|emerald|green|teal|cyan|amber|yellow|orange|rose|red|pink)-(?:50|100|200))(?:\/\d+)?$/;
const lightBorderPattern =
  /^(?:hover:|group-hover:)?(?:border|divide|ring)-(?:white|(?:slate|sky|blue|indigo|violet|purple|emerald|green|teal|cyan|amber|yellow|orange|rose|red|pink)-(?:50|100|200|300))(?:\/\d+)?$/;
const darkTextPattern =
  /^(?:hover:|group-hover:)?text-(?:slate-(?:400|500|600|700|800|900|950)|(?:sky|blue|indigo|violet|purple|emerald|green|teal|cyan|amber|yellow|orange|rose|red|pink)-(?:600|700|800|900|950))(?:\/\d+)?$/;
const glassWhiteOverlayPattern =
  /^(?:hover:|group-hover:)?(?:bg|from|via|to|border|ring|divide)-white\/(?:[0-2]?\d|30|35)$/;

for (const file of sourceFiles.filter((file) => /\.(?:ts|tsx)$/.test(file))) {
  const content = await fs.readFile(file, "utf8");
  content.split(/\r?\n/).forEach((line, index) => {
    themeTokenPattern.lastIndex = 0;
    let match;
    while ((match = themeTokenPattern.exec(line)) !== null) {
      const cls = match[1];
      if (
        !lightBgPattern.test(cls) &&
        !lightBorderPattern.test(cls) &&
        !darkTextPattern.test(cls)
      ) {
        continue;
      }
      if (glassWhiteOverlayPattern.test(cls)) continue;
      const escapedSelector = "." + cls.replace(/[:/[\]#().]/g, "\\$&");
      if (!darkThemeSection.includes(escapedSelector)) {
        report(
          file,
          index + 1,
          "unthemed-dark-class",
          `Unmapped "${cls}" in src/styles/themes.css (dark themes dusk/lagoon): ${line.trim()}`,
        );
      }
    }
  });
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
          "banned decorative AI-slop icons (Sparkles, Wand2, WandSparkles)",
          "4-theme dark-mode class coverage against src/styles/themes.css",
        ],
      },
      null,
      2,
    ),
  );
}
