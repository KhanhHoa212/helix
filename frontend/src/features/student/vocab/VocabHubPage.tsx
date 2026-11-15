import { useQuery } from "@tanstack/react-query";
import { Check, Moon, NotebookPen } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { ErrorState } from "@/components/common/AsyncStates";
import { DolphinLoader } from "@/components/common/DolphinMascot";
import { buttonClassName } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { VOCAB_KEY, vocabApi } from "./vocabApi";
import { stageNumber, VOCAB_TIERS, type VocabTier } from "./vocabStages";
import type {
  VocabLessonSummary,
  VocabListSummary,
  VocabOverview,
} from "./vocabTypes";
import { TierArt } from "./VocabArt";
import { VOCAB_CSS, VocabPhin, VocabStars } from "./VocabPhin";
import { VocabRulesGrid } from "./VocabRulesPanel";
import { VocabWalletProvider } from "./VocabWallet";

export default function VocabHubPage() {
  return (
    <VocabWalletProvider>
      <VocabHub />
    </VocabWalletProvider>
  );
}

function VocabHub() {
  const { t } = useTranslation("vocab");
  const overview = useQuery({
    queryKey: VOCAB_KEY,
    queryFn: vocabApi.overview,
  });

  if (overview.isPending) return <DolphinLoader label={t("loading")} />;
  if (overview.isError || !overview.data)
    return (
      <ErrorState
        error={{ message: t("loadError") }}
        onRetry={() => void overview.refetch()}
      />
    );
  const data = overview.data;

  return (
    <div className="mx-auto w-full max-w-6xl pb-28 lg:pb-24">
      <style>{VOCAB_CSS}</style>
      <Header data={data} />
      <section className="mt-8" aria-labelledby="vocab-rules">
        <h2 id="vocab-rules" className="text-lg font-bold text-ink">
          {t("rules.title")}
        </h2>
        <p className="mt-1 text-sm text-ink-muted">{t("rules.intro")}</p>
        <div className="mt-4">
          <VocabRulesGrid rules={data.rules} />
        </div>
      </section>
      {VOCAB_TIERS.map(({ tier, lists }) => (
        <TierSection
          key={tier}
          tier={tier}
          lists={lists.map((l) => data.lists[l - 1])}
        />
      ))}
    </div>
  );
}

function Header({ data }: { data: VocabOverview }) {
  const { t } = useTranslation("vocab");
  const percent = Math.round(
    (data.wordsRemembered / Math.max(1, data.totalWords)) * 100,
  );
  const line =
    data.wordsSeen === 0
      ? t("phin.hubFirst")
      : data.coinsToday > 0
        ? t("phin.hubEarned", { coins: data.coinsToday })
        : t("phin.hubBack", { count: data.wordsRemembered });

  return (
    <header>
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="min-w-0 max-w-2xl">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brand-700">
            {t("eyebrow")}
          </p>
          <h1 className="mt-1 text-[clamp(28px,3vw,38px)] font-extrabold leading-tight text-ink">
            {t("title")}
          </h1>
          <p className="mt-2 leading-relaxed text-ink-muted">{t("subtitle")}</p>
        </div>
        <Link
          to="/student/vocab/notebook"
          className={buttonClassName({ variant: "secondary" })}
        >
          <NotebookPen className="h-4 w-4" aria-hidden />
          {t("openNotebook", { count: data.wordsSeen })}
        </Link>
      </div>

      <div className="mt-6 grid overflow-hidden rounded-xl border border-line bg-white md:grid-cols-[1.4fr_1fr]">
        <div className="flex items-center gap-4 p-5">
          <VocabPhin
            text={line}
            mood={data.coinsToday > 0 ? "excited" : "happy"}
            size={72}
            bubble={false}
          />
        </div>
        <dl className="grid grid-cols-2 border-t border-line md:border-l md:border-t-0">
          <Stat
            label={t("stats.remembered")}
            value={`${data.wordsRemembered}`}
            suffix={`/ ${data.totalWords}`}
            hint={t("stats.percent", { percent })}
          >
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-brand-600"
                style={{ width: `${Math.max(percent, 1)}%` }}
              />
            </div>
          </Stat>
          <Stat
            label={t("stats.coinsToday")}
            value={`+${data.coinsToday}`}
            hint={t("stats.noDailyLimit")}
            className="border-l border-line"
          />
        </dl>
      </div>

      {!data.hasDolphin && data.pendingCoins > 0 && (
        <Link
          to="/student/pond"
          className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100"
        >
          {t("pendingNoDolphin", { coins: data.pendingCoins })}
          <span aria-hidden>→</span>
        </Link>
      )}
    </header>
  );
}

function Stat({
  label,
  value,
  suffix,
  hint,
  className,
  children,
}: {
  label: string;
  value: string;
  suffix?: string;
  hint: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn("p-5", className)}>
      <dt className="text-xs font-semibold text-ink-subtle">{label}</dt>
      <dd className="mt-1">
        <span className="text-2xl font-bold tabular-nums text-ink">
          {value}
        </span>
        {suffix && (
          <span className="ml-1 text-sm text-ink-subtle">{suffix}</span>
        )}
        <span className="mt-0.5 block text-xs text-ink-subtle">{hint}</span>
        {children}
      </dd>
    </div>
  );
}

const DEPTH: Record<VocabTier, string> = {
  shallow: "0–10 m",
  reef: "10–40 m",
  deep: "40 m+",
};

function TierSection({
  tier,
  lists,
}: {
  tier: VocabTier;
  lists: VocabListSummary[];
}) {
  const { t } = useTranslation("vocab");
  const first = lists[0].list;
  const last = lists[lists.length - 1].list;
  return (
    <section className="mt-10" aria-labelledby={`tier-${tier}`}>
      <div className="relative flex items-end justify-between gap-4 border-b border-line pb-3">
        <div>
          <p className="text-xs font-semibold tabular-nums text-ink-subtle">
            {DEPTH[tier]} · {t("stageRange", { from: first, to: last })}
          </p>
          <h2 id={`tier-${tier}`} className="mt-0.5 text-lg font-bold text-ink">
            {t(`tiers.${tier}.title`)}
          </h2>
          <p className="text-sm text-ink-muted">
            {t(`tiers.${tier}.description`)}
          </p>
        </div>
        <TierArt
          tier={tier}
          className="hidden h-20 w-40 shrink-0 text-brand-900 opacity-30 sm:block"
        />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {lists.map((summary) => (
          <StageCard key={summary.list} summary={summary} />
        ))}
      </div>
    </section>
  );
}

function StageCard({ summary }: { summary: VocabListSummary }) {
  const { t } = useTranslation("vocab");
  const navigate = useNavigate();
  const progress = Math.round(
    (summary.wordsRemembered / Math.max(1, summary.wordCount)) * 100,
  );
  return (
    <article className="flex flex-col rounded-xl border border-line bg-white p-4 transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold tabular-nums text-ink-subtle">
            {t("stageLabel", { list: stageNumber(summary.list) })}
          </p>
          <h3 className="truncate font-bold text-ink">
            {t(`stages.${summary.list}` as "stages.1")}
          </h3>
        </div>
        <span className="shrink-0 text-xs tabular-nums text-ink-subtle">
          {summary.stars}/9 ★
        </span>
      </div>
      <p className="mt-2 line-clamp-1 text-xs text-ink-subtle">
        {summary.previewWords.join(", ")}
      </p>
      <div className="mt-3">
        <div className="flex justify-between text-xs text-ink-muted">
          <span>
            {t("rememberedOf", {
              count: summary.wordsRemembered,
              total: summary.wordCount,
            })}
          </span>
          <span className="tabular-nums">{progress}%</span>
        </div>
        <div className="mt-1 h-1 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-brand-600 transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-1.5">
        {summary.lessons.map((lesson) => (
          <LessonButton
            key={lesson.lesson}
            lesson={lesson}
            onOpen={() =>
              navigate(`/student/vocab/${lesson.list}/${lesson.lesson}`)
            }
          />
        ))}
      </div>
    </article>
  );
}

function LessonButton({
  lesson,
  onOpen,
}: {
  lesson: VocabLessonSummary;
  onOpen: () => void;
}) {
  const { t } = useTranslation("vocab");
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex flex-col items-center gap-1 rounded-lg border px-1 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600",
        lesson.doneToday
          ? "border-line bg-slate-50 text-ink-subtle"
          : "border-line text-ink hover:border-brand-200 hover:bg-brand-50",
      )}
      aria-label={t("lessonAria", {
        lesson: lesson.lesson,
        stars: lesson.stars,
      })}
    >
      <span className="flex items-center gap-1">
        {lesson.stars === 3 && !lesson.doneToday && (
          <Check className="h-3 w-3 text-emerald-600" aria-hidden />
        )}
        {t("lessonShort", { lesson: lesson.lesson })}
      </span>
      {lesson.doneToday ? (
        <span className="inline-flex items-center gap-0.5 whitespace-nowrap text-[10px] font-medium">
          <Moon className="h-3 w-3" aria-hidden /> {t("doneToday")}
        </span>
      ) : (
        <VocabStars stars={lesson.stars} size={11} />
      )}
    </button>
  );
}
