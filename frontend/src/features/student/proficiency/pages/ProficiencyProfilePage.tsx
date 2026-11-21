import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, GraduationCap } from "lucide-react";
import { Button } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { useAuth } from "@/features/auth/AuthContext";
import { adaptivePlacementApi } from "@/features/assessments/api/adaptivePlacementApi";
import { aiPracticeApi } from "@/features/student/ai-practice/api/aiPracticeApi";
import { AttemptStatusChip } from "@/features/student/placement/components/AttemptStatusChip";
import { PlacementRetakePanel } from "@/features/student/placement/components/PlacementRetakePanel";
import { placementRoutes } from "@/features/student/placement/paths";
import { useTranslation } from "@/shared/i18n";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { skillRows, splitSkills } from "../proficiencyModel";
import { SkillLevelCard } from "../components/SkillLevelCard";
import { SkillLevelTrack } from "../components/SkillLevelTrack";

const PAGE_SIZE = 10;

export default function ProficiencyProfilePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const student = user?.role === "Student";

  const contextQuery = useQuery({
    queryKey: ["ai-practice", "context"],
    queryFn: () => aiPracticeApi.getContextSummary(),
    enabled: student,
    staleTime: 30000,
  });
  const availabilityQuery = useQuery({
    queryKey: ["adaptive-placement", "availability"],
    queryFn: adaptivePlacementApi.availability,
    enabled: student,
    staleTime: 30000,
  });
  const historyQuery = useQuery({
    queryKey: ["placement-history", user?.id, page],
    queryFn: () => adaptivePlacementApi.history(user!.id, undefined, page),
    enabled: student,
    staleTime: 60000,
    placeholderData: (previous) => previous,
  });

  const context = contextQuery.data;
  const availability = availabilityQuery.data;
  const evidence = context?.placementEvidence ?? null;
  const level =
    availability?.currentLevel ??
    context?.placementLevel ??
    evidence?.estimatedCefr ??
    null;
  const holding =
    availability?.levelHolding ?? context?.placementLevelHolding ?? false;
  const totalTests = historyQuery.data?.totalCount ?? 0;
  // A first test is started from the Learning Hub; "retake" only makes sense once a test exists.
  const hasTest = Boolean(
    level || availability?.latestResultAttemptId || totalTests > 0,
  );
  const loading = contextQuery.isLoading || availabilityQuery.isLoading;
  const failed =
    (contextQuery.isError && !context) ||
    (availabilityQuery.isError && !availability);

  // The skills the test covers: the running policy's, else those of the last result, else the placement skills.
  const covered =
    availability?.policy?.skills ??
    evidence?.skills.map((skill) => skill.skillCode) ??
    null;
  const split = splitSkills(covered, context?.skillLevels);
  const measuredRows = skillRows(context?.skillLevels, split.measured);
  const otherRows = skillRows(context?.skillLevels, split.other);

  const back = (
    <Link
      to={placementRoutes.hub}
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:text-sky-800 hover:underline"
    >
      <ArrowLeft size={16} />
      {t("assessments:adaptive.backToHub")}
    </Link>
  );

  return (
    <main
      className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6"
      data-proficiency-page
    >
      {back}
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
          <GraduationCap size={24} className="text-brand-700" aria-hidden />
          {t("assessments:adaptive.profile.title")}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {t("assessments:adaptive.profile.intro")}
        </p>
      </header>

      {loading ? (
        <div role="status" className="space-y-3">
          <span className="sr-only">{t("assessments:adaptive.loading")}</span>
          <div
            aria-hidden
            className="h-40 animate-pulse rounded-2xl bg-slate-100"
          />
          <div
            aria-hidden
            className="h-56 animate-pulse rounded-2xl bg-slate-100"
          />
        </div>
      ) : failed ? (
        <div
          role="alert"
          className="space-y-3 rounded-2xl border border-red-200 bg-red-50 p-5"
        >
          <p className="text-sm text-red-800">
            {t("assessments:adaptive.profile.loadError")}
          </p>
          <Button
            variant="outline"
            onClick={() => {
              void contextQuery.refetch();
              void availabilityQuery.refetch();
            }}
          >
            {t("assessments:adaptive.retry")}
          </Button>
        </div>
      ) : (
        <>
          <section
            aria-labelledby="proficiency-current"
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h2
                  id="proficiency-current"
                  className="text-xs font-semibold uppercase tracking-wider text-slate-500"
                >
                  {t("assessments:adaptive.profile.currentLevel")}
                </h2>
                <p
                  data-current-level={level ?? "none"}
                  className="mt-1 text-3xl font-bold tracking-tight text-brand-950"
                >
                  {level
                    ? t("assessments:adaptive.levelLabel", { level })
                    : t("assessments:adaptive.profile.notMeasured")}
                </p>
                {level && evidence && (
                  <p className="mt-1 text-sm text-slate-600">
                    {t("assessments:adaptive.profile.measuredOn", {
                      date: formatDateTime(evidence.completedAt),
                    })}
                    {totalTests > 0 &&
                      ` · ${t("assessments:adaptive.profile.basedOn", { count: totalTests })}`}
                  </p>
                )}
                {!level && (
                  <p className="mt-1 max-w-xl text-sm text-slate-600">
                    {t("assessments:adaptive.profile.notMeasuredHelp")}
                  </p>
                )}
              </div>
              {!level && !availability?.resumeAttemptId && (
                <Button onClick={() => navigate(placementRoutes.hub)}>
                  {t("assessments:adaptive.profile.goToHub")}
                </Button>
              )}
            </div>
            {level && (
              <SkillLevelTrack
                level={level}
                emphasis
                label={t("assessments:adaptive.profile.trackLabel", {
                  skill: t("assessments:adaptive.profile.overall"),
                  level,
                })}
              />
            )}
            {level && (
              <p className="text-xs leading-5 text-slate-500">
                {t("assessments:adaptive.profile.overallHelp")}
              </p>
            )}
            {holding && level && (
              <p
                role="note"
                data-level-holding
                className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900"
              >
                {t("assessments:adaptive.levelHolding", {
                  level,
                  latest: availability?.latestLevel ?? "",
                })}
              </p>
            )}
            {availability && hasTest && (
              <div className="max-w-md">
                {/* The note above already says the level is being confirmed, so the panel does not repeat it. */}
                <PlacementRetakePanel availability={availability} />
              </div>
            )}
          </section>

          <section aria-labelledby="proficiency-skills" className="space-y-3">
            <div>
              <h2
                id="proficiency-skills"
                className="text-lg font-bold text-slate-900"
              >
                {t("assessments:adaptive.profile.skillsTitle")}
              </h2>
              <p className="text-sm text-slate-600">
                {t("assessments:adaptive.profile.skillsHelp")}
              </p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {measuredRows.map((row) => (
                <SkillLevelCard key={row.skill} row={row} />
              ))}
            </div>
          </section>

          <section
            aria-labelledby="proficiency-other"
            className="space-y-3"
            data-other-skills
          >
            <div>
              <h2
                id="proficiency-other"
                className="text-lg font-bold text-slate-900"
              >
                {t("assessments:adaptive.profile.otherSkillsTitle")}
              </h2>
              <p className="text-sm text-slate-600">
                {t("assessments:adaptive.profile.otherSkillsHelp")}
              </p>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {otherRows.map((row) => (
                <SkillLevelCard key={row.skill} row={row} />
              ))}
            </div>
          </section>
        </>
      )}

      <section
        aria-labelledby="proficiency-history"
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <h2
          id="proficiency-history"
          className="text-lg font-bold text-slate-900"
        >
          {t("assessments:adaptive.profile.historyTitle")}
        </h2>
        {historyQuery.isLoading ? (
          <p role="status" className="text-sm text-slate-500">
            {t("assessments:adaptive.loading")}
          </p>
        ) : historyQuery.isError && !historyQuery.data ? (
          <div role="alert" className="space-y-2">
            <p className="text-sm text-red-800">
              {t("assessments:adaptive.historyError")}
            </p>
            <Button
              variant="outline"
              onClick={() => void historyQuery.refetch()}
            >
              {t("assessments:adaptive.retry")}
            </Button>
          </div>
        ) : !historyQuery.data?.items.length ? (
          <p className="text-sm text-slate-600">
            {t("assessments:adaptive.profile.historyEmpty")}
          </p>
        ) : (
          <>
            <ul className="divide-y divide-slate-100" data-test-history>
              {historyQuery.data.items.map((row) => (
                <li
                  key={row.attemptId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-slate-800">
                      {formatDateTime(row.testedAt)}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <AttemptStatusChip row={row} />
                      {row.answeredItems !== null && (
                        <span>
                          {t("assessments:adaptive.historyAnswered", {
                            count: row.answeredItems,
                          })}
                        </span>
                      )}
                      {row.totalScore !== null && row.maxScore !== null && (
                        <span>
                          {t("assessments:adaptive.historyScore", {
                            earned: row.totalScore,
                            max: row.maxScore,
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    className="gap-1 text-xs"
                    aria-label={`${t("assessments:adaptive.viewResult")} ${formatDate(row.testedAt)}`}
                    onClick={() =>
                      navigate(`/student/placement/adaptive/${row.attemptId}`)
                    }
                  >
                    <ExternalLink size={13} />
                    {t("assessments:adaptive.viewResult")}
                  </Button>
                </li>
              ))}
            </ul>
            <Pagination
              page={page}
              totalPages={historyQuery.data.totalPages}
              totalCount={historyQuery.data.totalCount}
              pageSize={PAGE_SIZE}
              onChange={setPage}
              hideOnSinglePage
            />
          </>
        )}
      </section>
    </main>
  );
}
