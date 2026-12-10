import assert from "node:assert/strict";
import { test } from "node:test";
import {
  auditStudentFile,
  resolveI18nKeyPresence,
} from "./student-audit.mjs";

const SAMPLE_EN = {
  common: { save: "Save" },
  pond: { ranking: { title: "Leaderboard" } },
  translation: {},
};

const SAMPLE_VI = {
  common: { save: "Lưu" },
  pond: { ranking: { title: "Bảng xếp hạng" } },
  translation: {},
};

test("resolveI18nKeyPresence resolves explicit namespaces and default namespaces", () => {
  assert.equal(
    resolveI18nKeyPresence(SAMPLE_EN, ["common", "pond"], null, "pond:ranking.title"),
    true,
  );
  assert.equal(
    resolveI18nKeyPresence(SAMPLE_EN, ["common", "pond"], "pond", "ranking.title"),
    true,
  );
  assert.equal(
    resolveI18nKeyPresence(SAMPLE_EN, ["common", "pond"], "pond", "ranking.missing"),
    false,
  );
});

test("auditStudentFile flags cross-role imports, Clean UI backlog items, and missing i18n keys", () => {
  const result = auditStudentFile({
    relativePath: "features/student/pond/PondLeaderboardPage.tsx",
    content: [
      'import { Something } from "@/features/admin/pages/Foo";',
      'const { t } = useTranslation("pond");',
      'const label = t("ranking.title");',
      'const missing = t("ranking.notFoundKey");',
      '<div className="mx-auto max-w-4xl bg-white shadow-[0_0_24px_rgba(0,0,0,0.4)]">',
      "</div>",
    ].join("\n"),
    enLocale: SAMPLE_EN,
    viLocale: SAMPLE_VI,
    namespaces: ["common", "pond"],
  });

  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].rule, "cross-role-ui-import");

  const warningRules = new Set(result.warnings.map((w) => w.rule));
  assert.ok(warningRules.has("clean-ui-neon-glow"));
  assert.ok(warningRules.has("leaderboard-layout-or-theme"));
  assert.ok(warningRules.has("i18n-missing-key"));
});
