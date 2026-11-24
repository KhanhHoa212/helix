import {
  BookText,
  Headphones,
  Languages,
  SpellCheck,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { formatNumber, formatPercent } from "@/shared/i18n/formatting";
import { formatDateTime } from "@/shared/utils/date";
import {
  isEstimatorAlgorithm,
  type AdaptiveResult,
} from "../api/adaptivePlacementApi";

// Mirrors AdaptivePlacementPolicy.Levels on the backend. Only used to compare ranks for the
// "some skills are ahead of the overall band" note below.
const CEFR_ORDER = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];
const rank = (level: string) => CEFR_ORDER.indexOf(level);
// A v3 skill is "uncertain" above this standard deviation, in levels. Mirrors PlacementEstimatorSettings.FinalSd on the backend,
// the same line the learning ledger uses to tell a measurement from an estimate.
const UNCERTAIN_SD = 0.8;
// From this many levels apart the overall level is only an average of unlike skills (the backend's SkillSpread note).
const FAR_APART = 2;

const SKILL_ICONS: Record<string, LucideIcon> = {
  Grammar: SpellCheck,
  Vocabulary: Languages,
  Reading: BookText,
  Listening: Headphones,
};

export function AdaptivePlacementResult({
  result,
}: {
  result: AdaptiveResult;
}) {
  const { t } = useTranslation();
  // v3 measures every skill as a level with a known uncertainty and averages them; v1 and v2 took the lowest supported level.
  const estimator = isEstimatorAlgorithm(result.methodVersion);
  // The v2 overall band is the lowest of the three skills' supported levels (a deliberately cautious
  // read, not an average) — see AdaptivePlacementSession.FinishAsync. Skills that cleared a higher
  // band than that get called out here so "A1 overall" doesn't read as "every skill is A1": CEFR
  // itself treats an uneven profile across skills as the normal case, not an exception to flag.
  const ahead =
    result.estimatedCefr && !estimator
      ? result.skills.filter(
          (skill) =>
            skill.supportedQuestionLevel &&
            rank(skill.supportedQuestionLevel) > rank(result.estimatedCefr!),
        )
      : [];
  // The reason text for a test that reached its question limit says how many were answered.
  const answered = result.skills.reduce((sum, skill) => sum + skill.count, 0);
  const farApart =
    estimator && (result.skillSpread ?? 0) >= FAR_APART
      ? result.skills.filter((skill) => skill.supportedQuestionLevel)
      : [];
  return (
    <div className="space-y-5" data-adaptive-result={result.attemptId}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {t("assessments:adaptive.resultTitle")}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {formatDateTime(result.completedAt)}
          </p>
        </div>
        {/* A raw total across questions of different levels is not a grade, so it is shown quietly, not as the headline. */}
        <div className="text-right">
          <p className="text-xs font-medium text-slate-500">
            {t("assessments:adaptive.rawScore")}
          </p>
          <p className="mt-0.5 text-sm font-semibold tabular-nums text-slate-700">
            {result.earned !== null && result.maximum !== null
              ? `${formatNumber(result.earned)} / ${formatNumber(result.maximum)}`
              : "—"}
          </p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {result.skills.map((skill) => {
          const Icon = SKILL_ICONS[skill.skillCode] ?? BookText;
          return (
            <section
              key={skill.skillCode}
              className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Icon
                    size={16}
                    className="text-sky-700 shrink-0"
                    aria-hidden
                  />
                  <span>
                    {t(`assessments:adaptive.skills.${skill.skillCode}`)}
                  </span>
                </h3>
                <span className="text-xs font-semibold tabular-nums text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                  {skill.maximum > 0
                    ? `${formatNumber(skill.earned)}/${formatNumber(skill.maximum)}`
                    : t("assessments:adaptive.noEvidence")}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {t("assessments:adaptive.evidenceCount", {
                  count: skill.count,
                })}
              </p>
              {skill.supportedQuestionLevel && (
                <div className="rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-900 border border-sky-100">
                  {t(
                    estimator
                      ? "assessments:adaptive.estimatedSkillLevel"
                      : "assessments:adaptive.supportedBand",
                    { level: skill.supportedQuestionLevel },
                  )}
                </div>
              )}
              {estimator &&
                (!skill.supportedQuestionLevel ||
                  (skill.posteriorSd ?? 0) > UNCERTAIN_SD) && (
                  <p
                    role="note"
                    data-skill-uncertain={skill.skillCode}
                    className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-900"
                  >
                    {t(
                      skill.supportedQuestionLevel
                        ? "assessments:adaptive.skillUncertain"
                        : "assessments:adaptive.skillTooFew",
                    )}
                  </p>
                )}
              {skill.bands.length > 0 && (
                <div className="space-y-2 pt-1 border-t border-slate-100">
                  {skill.bands.map((band) => {
                    const percent =
                      band.maximum > 0 ? (100 * band.earned) / band.maximum : 0;
                    return (
                      <div key={band.level} className="space-y-1">
                        <div className="flex justify-between gap-2 text-xs text-slate-600">
                          <span className="font-medium">
                            {band.level} ·{" "}
                            {t("assessments:adaptive.evidenceCount", {
                              count: band.count,
                            })}
                          </span>
                          <span className="tabular-nums font-semibold text-slate-700">
                            {formatPercent(percent / 100)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          {percent > 0 ? (
                            <div
                              className="h-full rounded-full bg-sky-600 transition-all duration-300"
                              style={{
                                width: `${Math.min(100, Math.max(8, percent))}%`,
                              }}
                            />
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <div className="rounded-2xl border border-sky-200/90 bg-sky-50/60 p-4 sm:p-5 text-sm leading-6 text-sky-950 space-y-3">
        <div className="flex items-center gap-3">
          {result.estimatedCefr && (
            <span className="inline-flex size-9 items-center justify-center rounded-xl bg-sky-600 text-white font-extrabold text-sm shadow-xs shrink-0">
              {result.estimatedCefr}
            </span>
          )}
          <div>
            <p className="font-bold text-base text-slate-900">
              {result.estimatedCefr
                ? t(
                    estimator
                      ? "assessments:adaptive.estimatedOverall"
                      : "assessments:adaptive.provisionalBand",
                    { level: result.estimatedCefr },
                  )
                : result.notReachedLevel
                  ? t("assessments:adaptive.notReachedTitle", {
                      level: result.notReachedLevel,
                    })
                  : t("assessments:adaptive.notEnoughEvidence")}
            </p>
            {result.estimatedCefr && (
              <p className="text-slate-500 text-xs mt-0.5">
                {t(
                  estimator
                    ? "assessments:adaptive.overallIsAverage"
                    : "assessments:adaptive.overallIsCautious",
                )}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-1.5 pt-2 border-t border-sky-100 text-xs text-sky-900/90">
          {farApart.length > 0 && (
            <p
              role="note"
              data-skills-far-apart
              className="font-medium text-amber-800 flex items-start gap-1.5"
            >
              <span className="size-1.5 rounded-full bg-amber-500 shrink-0 mt-1.5" />
              <span>
                {t("assessments:adaptive.skillsFarApart", {
                  skills: farApart
                    .map((skill) =>
                      t("assessments:adaptive.skillAheadItem", {
                        name: t(`assessments:adaptive.skills.${skill.skillCode}`),
                        level: skill.supportedQuestionLevel,
                      }),
                    )
                    .join(", "),
                })}
              </span>
            </p>
          )}
          {!result.estimatedCefr && result.notReachedLevel && (
            <p className="text-sky-800 flex items-start gap-1.5">
              <span className="size-1.5 rounded-full bg-sky-500 shrink-0 mt-1.5" />
              <span>
                {t("assessments:adaptive.notReachedHelp", {
                  level: result.notReachedLevel,
                })}
              </span>
            </p>
          )}
          {ahead.length > 0 && (
            <p className="text-sky-800 flex items-start gap-1.5">
              <span className="size-1.5 rounded-full bg-sky-500 shrink-0 mt-1.5" />
              <span>
                {t("assessments:adaptive.skillsAhead", {
                  skills: ahead
                    .map((skill) =>
                      t("assessments:adaptive.skillAheadItem", {
                        name: t(`assessments:adaptive.skills.${skill.skillCode}`),
                        level: skill.supportedQuestionLevel,
                      }),
                    )
                    .join(", "),
                })}
              </span>
            </p>
          )}
          <p className="text-slate-600 flex items-start gap-1.5">
            <span className="size-1.5 rounded-full bg-slate-400 shrink-0 mt-1.5" />
            <span>{t("assessments:adaptive.resultLimit")}</span>
          </p>
          {!!result.repeatedItems && (
            <p className="text-sky-800 flex items-start gap-1.5">
              <span className="size-1.5 rounded-full bg-sky-500 shrink-0 mt-1.5" />
              <span>
                {t("assessments:adaptive.repeatedHelp", {
                  count: result.repeatedItems,
                })}
              </span>
            </p>
          )}
          <p className="font-semibold text-sky-800 flex items-start gap-1.5">
            <span className="size-1.5 rounded-full bg-sky-600 shrink-0 mt-1.5" />
            <span>
              {t(`assessments:adaptive.reasons.${result.completionReason}`, {
                count: answered,
                defaultValue: t("assessments:adaptive.finished"),
              })}
            </span>
          </p>
        </div>
      </div>
      <p className="text-xs leading-5 text-slate-500">
        {t("assessments:adaptive.scoreLimit")}
      </p>
    </div>
  );
}
