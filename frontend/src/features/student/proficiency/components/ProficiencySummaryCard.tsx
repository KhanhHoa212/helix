import { useEffect, useRef, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  RefreshCw,
  Sparkles,
  ThumbsUp,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui";
import { useLanguage, useTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import {
  proficiencySummaryApi,
  type ProficiencyFallbackItem,
  type ProficiencySummaryPoint,
  type ProficiencySummaryView,
} from "../api/proficiencySummaryApi";

const queryKey = (language: string) => ["proficiency-summary", language];

/**
 * The overall review on the proficiency profile: an AI summary of the student's strengths, points to work on and next steps, every point
 * labelled with where its evidence comes from. While a summary is written, when writing failed or when there is none, the system's own
 * picks from the same evidence are shown instead. A missing or out-of-date summary is requested once per visit; a current one costs no AI
 * call.
 */
export function ProficiencySummaryCard() {
  const { t } = useTranslation();
  const language = useLanguage();
  const queryClient = useQueryClient();
  const requested = useRef(new Set<string>());

  const query = useQuery({
    queryKey: queryKey(language),
    queryFn: () => proficiencySummaryApi.get(language),
    staleTime: 30000,
    // Another tab or request is writing it: look again until it is done.
    refetchInterval: (current) =>
      current.state.data?.status === "Generating" ? 4000 : false,
  });
  const generate = useMutation({
    mutationFn: () => proficiencySummaryApi.generate(language),
    onSuccess: (view) => queryClient.setQueryData(queryKey(language), view),
  });

  const status = query.data?.status;
  useEffect(() => {
    if (
      (status === "Missing" || status === "Stale") &&
      !requested.current.has(language)
    ) {
      requested.current.add(language);
      generate.mutate();
    }
    // generate.mutate is stable; asking once per language and visit is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, language]);

  const view = query.data;
  if (query.isLoading)
    return (
      <div
        role="status"
        aria-label={t("assessments:adaptive.loading")}
        className="h-40 animate-pulse rounded-[24px] border border-slate-200/60 bg-slate-100"
      />
    );
  if (query.isError && !view)
    return (
      <section
        role="alert"
        className="space-y-2 rounded-[24px] border border-red-200 bg-red-50/70 p-5"
      >
        <p className="text-sm text-red-800">
          {t("assessments:adaptive.profile.summary.loadError")}
        </p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          {t("assessments:adaptive.retry")}
        </Button>
      </section>
    );
  if (!view || view.status === "NotEnoughEvidence") return null;

  const writing = generate.isPending || view.status === "Generating";
  return (
    <section
      aria-labelledby="proficiency-summary"
      data-proficiency-summary={writing ? "Generating" : view.status}
      className="rounded-[24px] border border-[var(--blue-100)] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="proficiency-summary"
          className="flex items-center gap-2 text-lg font-bold text-slate-900"
        >
          <Sparkles size={18} className="text-brand-700" aria-hidden />
          <span>{t("assessments:adaptive.profile.summary.title")}</span>
        </h2>
        {writing && (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 rounded-full border border-brand-100 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800"
          >
            <RefreshCw size={12} className="animate-spin" aria-hidden />
            {t("assessments:adaptive.profile.summary.writing")}
          </span>
        )}
      </div>

      {view.status === "Unavailable" ? (
        <p className="text-sm text-slate-500">
          {t("assessments:adaptive.profile.summary.unavailable")}
        </p>
      ) : view.content ? (
        <Written view={view} />
      ) : (
        <Picks
          view={view}
          failed={view.status === "Failed" && !writing}
          onRetry={() => generate.mutate()}
        />
      )}

      {view.status !== "Unavailable" && (
        <p className="border-t border-slate-100 pt-3 text-[11px] leading-5 text-slate-500">
          {t("assessments:adaptive.profile.summary.basis", {
            count: view.basis.tests,
            tests: view.basis.tests,
            practice:
              view.basis.speakingSessions +
              view.basis.listeningQuizzes +
              view.basis.dictationGames,
          })}
          {view.content && view.generatedAt && (
            <>
              {" "}
              {t("assessments:adaptive.profile.summary.writtenOn", {
                date: formatDate(view.generatedAt),
              })}
            </>
          )}
        </p>
      )}
    </section>
  );
}

function Written({ view }: { view: ProficiencySummaryView }) {
  const { t } = useTranslation();
  const content = view.content!;
  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-slate-700">{content.summary}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <PointList
          title={t("assessments:adaptive.profile.summary.strengths")}
          icon={<ThumbsUp size={15} className="text-emerald-600" aria-hidden />}
          points={content.strengths}
          empty={t("assessments:adaptive.profile.summary.noStrengths")}
          tone="emerald"
        />
        <PointList
          title={t("assessments:adaptive.profile.summary.improvements")}
          icon={<Wrench size={15} className="text-amber-600" aria-hidden />}
          points={content.improvements}
          empty={t("assessments:adaptive.profile.summary.noImprovements")}
          tone="amber"
        />
      </div>
      {content.nextSteps.length > 0 && (
        <div className="space-y-2 rounded-2xl bg-slate-50 p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {t("assessments:adaptive.profile.summary.nextSteps")}
          </h3>
          <ul className="space-y-1.5">
            {content.nextSteps.map((step, index) => (
              <li
                key={index}
                className="flex gap-2 text-sm leading-6 text-slate-700"
              >
                <ArrowRight
                  size={14}
                  className="mt-1 shrink-0 text-brand-600"
                  aria-hidden
                />
                <span>{step.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function PointList({
  title,
  icon,
  points,
  empty,
  tone,
}: {
  title: string;
  icon: ReactNode;
  points: ProficiencySummaryPoint[];
  empty: string;
  tone: "emerald" | "amber";
}) {
  const { t } = useTranslation();
  return (
    <div
      className={cn(
        "space-y-2 rounded-2xl border p-4",
        tone === "emerald"
          ? "border-emerald-100 bg-emerald-50/40"
          : "border-amber-100 bg-amber-50/40",
      )}
    >
      <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
        {icon}
        {title}
      </h3>
      {points.length ? (
        <ul className="space-y-2.5">
          {points.map((point, index) => (
            <li key={index} className="space-y-1">
              <p className="text-sm leading-6 text-slate-700">{point.text}</p>
              <div className="flex flex-wrap gap-1">
                {point.sources.map((source) => (
                  <span
                    key={source}
                    className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-500"
                  >
                    {t(`assessments:adaptive.profile.summary.source.${source}`)}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">{empty}</p>
      )}
    </div>
  );
}

/** The system's own picks, worded here: shown while there is no AI summary to show. */
function Picks({
  view,
  failed,
  onRetry,
}: {
  view: ProficiencySummaryView;
  failed: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const skill = (name: string | null) =>
    name
      ? t(`assessments:adaptive.profile.skillNames.${name}`, {
          defaultValue: name,
        })
      : "";
  const word = (item: ProficiencyFallbackItem) =>
    item.kind === "Speaking"
      ? t("assessments:adaptive.profile.summary.pick.speaking", {
          pattern: item.label,
        })
      : t(
          item.kind === "Topic"
            ? "assessments:adaptive.profile.summary.pick.topic"
            : "assessments:adaptive.profile.summary.pick.band",
          {
            skill: skill(item.skill),
            topic: item.label,
            level: item.label,
            correct: item.correct ?? 0,
            total: item.total ?? 0,
          },
        );
  const { strengths, improvements } = view.fallback;
  const toPoints = (items: ProficiencyFallbackItem[]) =>
    items.map<ProficiencySummaryPoint>((item) => ({
      text: word(item),
      sources: [item.kind === "Speaking" ? "Speaking" : "Placement"],
    }));
  return (
    <div className="space-y-4" data-summary-picks>
      <p className="text-xs leading-5 text-slate-500">
        {failed
          ? t("assessments:adaptive.profile.summary.failed")
          : t("assessments:adaptive.profile.summary.picksNote")}
      </p>
      {strengths.length || improvements.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          <PointList
            title={t("assessments:adaptive.profile.summary.strengths")}
            icon={
              <ThumbsUp size={15} className="text-emerald-600" aria-hidden />
            }
            points={toPoints(strengths)}
            empty={t("assessments:adaptive.profile.summary.noStrengths")}
            tone="emerald"
          />
          <PointList
            title={t("assessments:adaptive.profile.summary.improvements")}
            icon={<Wrench size={15} className="text-amber-600" aria-hidden />}
            points={toPoints(improvements)}
            empty={t("assessments:adaptive.profile.summary.noImprovements")}
            tone="amber"
          />
        </div>
      ) : (
        <p className="text-sm text-slate-500">
          {t("assessments:adaptive.profile.summary.noPicks")}
        </p>
      )}
      {failed && (
        <Button variant="outline" className="gap-1.5" onClick={onRetry}>
          <RefreshCw size={13} aria-hidden />
          {t("assessments:adaptive.profile.summary.retry")}
        </Button>
      )}
    </div>
  );
}
