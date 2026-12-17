import { useEffect, useId, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Headphones,
  MessagesSquare,
  Mic,
  Pointer,
  Sparkles,
  Volume2,
} from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { getScenarioPersona, type ScenarioPersona } from "../data/scenarios";
import { isFreeChat as isFreeChatId, scenarioDisplayTitle } from "../data/freeChat";
import { useSpeechPlayerState } from "../hooks/useSpeechPlayerState";
import { formatMistakeTag } from "../utils/formatMistake";
import * as speechPlayer from "@/shared/audio/speechPlayer";
import { WORD_STYLE, colourLine, isWeak } from "../utils/wordColour";
import { WordDetail } from "./ColouredWords";
import type {
  AiConversationTurn,
  AiObjective,
  AiPracticeSession,
  AiScenarioPreset,
  AiSessionSummary,
  WorkoutMode,
} from "../types";

/* ------------------------------------------------------------------------------------------
 * One report, two places: right after a call (full page) and from History (inside a dialog).
 * `AiSessionReportBody` is the shared content; each place adds its own frame and actions.
 *
 * Wide screens: your conversation on the left, a summary column on the right.
 * Phones: the score, then two tabs (Focus | Conversation) and a bar with the next action.
 * ---------------------------------------------------------------------------------------- */

/* --- Score ---------------------------------------------------------------------------- */

function ScoreRing({ score }: { score: number }) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const tone =
    score >= 80
      ? "stroke-emerald-600"
      : score >= 60
        ? "stroke-brand-600"
        : "stroke-amber-600";
  const bgTone =
    score >= 80
      ? "text-emerald-700"
      : score >= 60
        ? "text-brand-800"
        : "text-amber-800";

  return (
    <div
      role="img"
      aria-label={`Overall score ${score} out of 100`}
      className="relative size-24 shrink-0 lg:size-28"
    >
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          strokeWidth="8"
          className="stroke-slate-100"
        />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          className={cn(tone, "transition-all duration-700")}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - Math.min(100, score) / 100)}
        />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className={cn("text-3xl font-extrabold leading-none lg:text-4xl", bgTone)}>
          {score}
        </span>
        <span className="mt-1 text-xs font-semibold text-ink-muted">Overall</span>
      </div>
    </div>
  );
}

function GoalList({ goals }: { goals: AiObjective[] }) {
  return (
    <ul className="space-y-2.5">
      {goals.map((goal) => (
        <li key={goal.text} className="flex items-start gap-3 text-[15px]">
          {goal.completed ? (
            <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-brand-600 text-white">
              <Check size={12} strokeWidth={3} aria-hidden />
            </span>
          ) : (
            <span
              aria-hidden
              className="mt-0.5 size-5 shrink-0 rounded-full border-2 border-slate-300"
            />
          )}
          <span className={goal.completed ? "text-ink" : "text-ink-muted"}>
            {goal.text}
            {!goal.completed && <span className="sr-only"> (not reached)</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* --- The mistakes of this call, grouped by kind ---------------------------------------- */

type FocusItem = {
  id: string;
  title: string;
  detail: string;
  /** A language mistake: the line that contains this text is highlighted. */
  excerpt?: string;
};

type FocusGroup = { kind: string; items: FocusItem[] };

/** Grammar first, then word use; any other kind the server sends comes last. */
const GROUP_ORDER = ["grammar", "vocabulary"];

/**
 * Every language mistake of the call (not only the first few), in one group per kind. Sounds are left out:
 * the mistakes practice trains grammar, tenses and word use, and the words said unclearly are already
 * marked in the conversation.
 */
function buildFocusGroups(summary: AiSessionSummary): FocusGroup[] {
  const groups = new Map<string, FocusItem[]>();
  const add = (kind: string, item: FocusItem) =>
    groups.set(kind, [...(groups.get(kind) ?? []), item]);

  (summary.newMistakes ?? [])
    .filter((m) => m.mistakeType?.toLowerCase() !== "pronunciation")
    .forEach((m, i) =>
      add((m.mistakeType || "grammar").toLowerCase(), {
        id: `mistake:${m.id || i}`,
        title: formatMistakeTag(m.grammarRuleTag, m.mistakeType),
        detail: `${m.originalExcerpt} → ${m.correctedExcerpt}`,
        excerpt: m.originalExcerpt,
      }),
    );
  const rank = (kind: string) => {
    const index = GROUP_ORDER.indexOf(kind);
    return index < 0 ? GROUP_ORDER.length : index;
  };
  return [...groups.entries()]
    .map(([kind, items]) => ({ kind, items }))
    .sort((a, b) => rank(a.kind) - rank(b.kind));
}

function FocusCard({
  groups,
  focusId,
  onFocus,
  actions,
}: {
  groups: FocusGroup[];
  focusId: string | null;
  onFocus: (id: string) => void;
  actions: React.ReactNode;
}) {
  const { t } = useTranslation();
  const groupLabel = (kind: string) =>
    kind === "grammar"
      ? t("studentHome:report.mistakeGrammar", "Grammar")
      : kind === "vocabulary"
        ? t("studentHome:report.mistakeWordUse", "Word use")
        : kind.charAt(0).toUpperCase() + kind.slice(1);

  return (
    <section className="rounded-2xl border border-line bg-white p-5">
      {/* The action sits next to the title: at the bottom, a long list pushed it off the screen. Two actions do not fit beside it, so
          they wrap under the title. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-ink">
          {t("studentHome:report.mistakesTitle", "Your mistakes")}
        </h2>
        {actions}
      </div>
      {groups.length > 0 ? (
        // A long list scrolls inside the card, so the sticky column never runs past the screen.
        <div className="mt-3 space-y-4 lg:max-h-[min(26rem,45vh)] lg:overflow-y-auto lg:pr-1">
          {groups.map((group) => (
            <div key={group.kind}>
              <h3 className="mb-1 flex items-center justify-between text-sm font-semibold text-ink-muted">
                <span>{groupLabel(group.kind)}</span>
                <span className="tabular-nums">{group.items.length}</span>
              </h3>
              <ul className="space-y-1">
                {group.items.map((item) => {
                  const active = focusId === item.id;
                  return (
                    <li key={item.id}>
                      {/* Picking a mistake lights up its line (or the words of its sound) in the conversation. */}
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => onFocus(item.id)}
                        className={cn(
                          "flex w-full cursor-pointer flex-col rounded-xl border px-3 py-2.5 text-left transition-colors",
                          active
                            ? "border-brand-200 bg-brand-50"
                            : "border-transparent hover:bg-surface-hover",
                        )}
                      >
                        <span className="text-[15px] font-semibold leading-snug text-ink">
                          {item.title}
                        </span>
                        <span className="text-sm text-ink-muted">
                          {item.detail}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-[15px] text-ink-muted">
          {t("studentHome:report.noMistakes", "Nothing to fix in this call. Excellent!")}
        </p>
      )}
    </section>
  );
}

/* --- Body ----------------------------------------------------------------------------- */

interface ReportBodyProps {
  summary: AiSessionSummary;
  turns: AiConversationTurn[];
  persona: ScenarioPersona;
  title: string;
  level?: string;
  /** e.g. "Nov 15, 4:21 PM"; shown under the title. */
  dateLabel?: string;
  onSpeak: (text: string) => void;
  onPracticeMistakes?: () => void;
  /** Sentences and sounds ready for the spoken "Fix it" drill: say each one again, corrected. */
  fixItCount?: number;
  onStartFixIt?: () => void;
  /** A free chat: no score, goals or level, so the score card gives way to a friendly recap. */
  isFreeChat?: boolean;
}

/** The free chat's replacement for the score card: nothing is graded, so it shows how much was talked and what is left to polish. */
function FreeChatRecap({
  turns,
  userTurns,
  toPolish,
}: {
  turns: AiConversationTurn[];
  userTurns: number;
  toPolish: number;
}) {
  const { t } = useTranslation();
  const times = turns
    .map((turn) => Date.parse(turn.createdAt))
    .filter((time) => Number.isFinite(time));
  const minutes =
    times.length > 1
      ? Math.max(1, Math.round((Math.max(...times) - Math.min(...times)) / 60000))
      : 1;
  const tiles = [
    { label: t("studentHome:freeChat.recapTurns", "Things you said"), value: userTurns },
    { label: t("studentHome:freeChat.recapMinutes", "Minutes talking"), value: minutes },
    { label: t("studentHome:freeChat.recapPolish", "To polish"), value: toPolish },
  ];
  return (
    <section className="rounded-2xl border border-line bg-gradient-to-br from-white via-sky-50/30 to-white p-5 shadow-sm">
      <div className="flex items-center gap-2.5">
        <span className="grid size-9 place-items-center rounded-xl bg-sky-100 text-sky-700">
          <MessagesSquare size={18} aria-hidden />
        </span>
        <p className="text-sm font-bold text-ink">
          {t("studentHome:freeChat.recapNoScore", "A relaxed chat: no score this time")}
        </p>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2.5">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-xl bg-white px-3 py-2.5 text-center ring-1 ring-line">
            <dd className="text-2xl font-extrabold tabular-nums text-ink">{tile.value}</dd>
            <dt className="mt-0.5 text-[11px] font-semibold leading-tight text-ink-muted">{tile.label}</dt>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[11px] leading-snug text-slate-500">
        {t(
          "studentHome:freeChat.recapNote",
          "Free chats are not scored and do not change your speaking level. Mistakes found here are saved so you can practise them later.",
        )}
      </p>
    </section>
  );
}

export function AiSessionReportBody({
  summary,
  turns,
  persona,
  title,
  level,
  dateLabel,
  onSpeak,
  onPracticeMistakes,
  fixItCount = 0,
  onStartFixIt,
  isFreeChat = false,
}: ReportBodyProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<"focus" | "conversation">("focus");
  const groups = buildFocusGroups(summary);
  const items = groups.flatMap((group) => group.items);
  // The practice and its count cover the mistakes listed here (grammar, tenses, word use), never sounds.
  const mistakesCount = items.length;
  const [focusId, setFocusId] = useState<string | null>(items[0]?.id ?? null);
  const focus = items.find((item) => item.id === focusId) ?? null;

  const canPractise = mistakesCount > 0 && !!onPracticeMistakes;
  const canFixIt = fixItCount > 0 && !!onStartFixIt;
  const goals = summary.objectives ?? [];
  const clarity = summary.pronunciation?.averageScore;
  const userTurns = turns.filter(
    (t) => t.role === "user" && t.content !== "[No speech detected]",
  ).length;

  // The goals are counted ("3/4"), not scored: the row says how many were reached, and only the missed ones are listed.
  const goalsDone = goals.filter((goal) => goal.completed).length;
  const missedGoals = goals.filter((goal) => !goal.completed);

  // Only the parts the call could measure; the overall score is their weighted mean (server side).
  const stats: { label: string; value: number; goals?: boolean }[] = [
    { label: t("studentHome:report.clearSounds", "Clear sounds"), value: clarity },
    { label: t("studentHome:report.fluency", "Fluency"), value: summary.fluencyScore },
    { label: t("studentHome:report.grammar", "Grammar"), value: summary.accuracyScore },
    goals.length > 0
      ? {
          label: t("studentHome:report.goals", "Goals"),
          value: Math.round((goalsDone / goals.length) * 100),
          goals: true,
        }
      : { label: t("studentHome:report.goals", "Goals"), value: summary.goalsScore },
  ].filter(
    (stat): stat is { label: string; value: number; goals?: boolean } =>
      typeof stat.value === "number",
  );

  const practiseLabel = t("studentHome:report.practiceMistakes", {
    count: mistakesCount,
    defaultValue: `Practise ${mistakesCount} ${mistakesCount === 1 ? "mistake" : "mistakes"}`,
  });
  const fixItLabel = t("studentHome:report.fixItButton", "Fix it · 2 min");
  // Phones: full-width buttons in the bar at the bottom. Wide screens: small ones beside the list's title. Practising the mistakes
  // leads; "Fix it" (say the sentences again, corrected) sits beside it.
  const actions = (canPractise || canFixIt) && (
    <div className={cn("grid gap-2", canPractise && canFixIt && "grid-cols-2")}>
      {canPractise && (
        <Button variant="primary" icon={ArrowRight} onClick={onPracticeMistakes}>
          {practiseLabel}
        </Button>
      )}
      {canFixIt && (
        <Button
          variant={canPractise ? "outline" : "primary"}
          icon={Mic}
          onClick={onStartFixIt}
        >
          {fixItLabel}
        </Button>
      )}
    </div>
  );
  const cardAction = (canPractise || canFixIt) && (
    <div className="ml-auto hidden shrink-0 flex-wrap justify-end gap-2 lg:flex">
      {canFixIt && (
        <Button
          variant={canPractise ? "outline" : "primary"}
          size="sm"
          icon={Mic}
          onClick={onStartFixIt}
        >
          {fixItLabel}
        </Button>
      )}
      {canPractise && (
        <Button
          variant="primary"
          size="sm"
          icon={ArrowRight}
          onClick={onPracticeMistakes}
        >
          {practiseLabel}
        </Button>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-ink lg:text-3xl">
          {title}
        </h1>
        {/* One short line: who the call was with, and (in History) when. The details live in the cards below. */}
        <p className="mt-1 text-[15px] text-ink-muted">
          {t("studentHome:roleplay.card.withPersona", {
            persona: persona.name,
            defaultValue: `With ${persona.name}`,
          })}
          {level && !isFreeChat ? ` · ${level}` : ""}
          {dateLabel ? ` · ${dateLabel}` : ""}
        </p>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_372px] lg:items-start xl:grid-cols-[minmax(0,1fr)_420px] 2xl:grid-cols-[minmax(0,1fr)_460px]">
        {/* The column on the right (wide screens); on phones its parts stack above the tabs. */}
        {/* Sticks right below the report's own sticky bar (56px, on the page and in the History dialog), not under it. */}
        <aside className="contents lg:sticky lg:top-14 lg:grid lg:grid-cols-[minmax(0,1fr)] lg:gap-5">
          {isFreeChat ? (
            <FreeChatRecap turns={turns} userTurns={userTurns} toPolish={mistakesCount} />
          ) : (
          <section className="rounded-2xl border border-line bg-gradient-to-br from-white via-sky-50/30 to-white p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row items-center gap-6">
              <ScoreRing score={summary.overallScore} />
              <div className="grid flex-1 w-full gap-3">
                {stats.map((stat) => {
                  const val = stat.value ?? 0;
                  const barColor =
                    val >= 80
                      ? "bg-emerald-500"
                      : val >= 60
                        ? "bg-sky-500"
                        : "bg-amber-500";
                  return (
                    <div key={stat.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-slate-600">{stat.label}</span>
                        {stat.goals ? (
                          <span className="inline-flex items-center gap-1 font-bold tabular-nums text-slate-900">
                            {goalsDone === goals.length && (
                              <Check size={13} strokeWidth={3} className="text-emerald-700" aria-hidden />
                            )}
                            {goalsDone}/{goals.length}
                          </span>
                        ) : (
                          <span className="text-slate-900 font-bold">
                            {stat.value}
                            <span className="text-[10px] text-slate-400 font-normal ml-0.5">/100</span>
                          </span>
                        )}
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={cn("h-full rounded-full transition-all duration-500", barColor)}
                          style={{ width: `${Math.min(100, Math.max(0, val))}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            {summary.levelProgress && !summary.isAbandoned && (
              <p
                className="mt-3 rounded-xl bg-brand-50 px-3 py-2 text-[12px] font-semibold leading-snug text-brand-800"
                data-level-progress
              >
                {summary.levelProgress.promoted
                  ? t("studentHome:report.levelUp", {
                      level: summary.levelProgress.level,
                      defaultValue: `Your estimated speaking level is now ${summary.levelProgress.level}.`,
                    })
                  : t("studentHome:report.levelProgress", {
                      level: summary.levelProgress.level,
                      count: summary.levelProgress.validSessions,
                      average: summary.levelProgress.averageScore ?? 0,
                      defaultValue: `Speaking ${summary.levelProgress.level}: ${summary.levelProgress.validSessions}/3 valid calls, average ${summary.levelProgress.averageScore ?? 0}/75 needed (none under 60).`,
                    })}
              </p>
            )}
            {missedGoals.length > 0 && (
              <div className="mt-4 border-t border-line/70 pt-4">
                <h2 className="mb-2.5 text-sm font-semibold text-ink">
                  {t("studentHome:report.nextTimeGoals", "Next time")}
                </h2>
                <GoalList goals={missedGoals} />
              </div>
            )}
          </section>
          )}

          <div
            role="tablist"
            aria-label="Report sections"
            className="grid grid-cols-2 rounded-xl border border-line bg-white p-1 lg:hidden"
          >
            {(
              [
                [
                  "focus",
                  items.length
                    ? `${t("studentHome:report.tabFocus", "Focus")} · ${items.length}`
                    : t("studentHome:report.tabFocus", "Focus"),
                ],
                [
                  "conversation",
                  t("studentHome:report.tabConversation", "Conversation"),
                ],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={cn(
                  "min-h-11 cursor-pointer rounded-lg text-[15px] font-semibold transition-colors",
                  tab === id
                    ? "bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200"
                    : "text-ink-muted",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            className={cn(
              "space-y-5",
              tab === "focus" ? "block" : "hidden lg:block",
            )}
          >
            <FocusCard
              groups={groups}
              focusId={focusId}
              onFocus={setFocusId}
              actions={cardAction}
            />
          </div>
        </aside>

        <div
          className={cn(
            "lg:col-start-1 lg:row-start-1",
            tab === "conversation" ? "block" : "hidden lg:block",
          )}
        >
          <ReportTranscript
            turns={turns}
            persona={persona}
            onSpeak={onSpeak}
            highlight={
              focus ? { excerpt: focus.excerpt } : null
            }
          />
        </div>
      </div>

      {/* Phones: the next action stays in reach while you read. */}
      {actions && (
        <div className="sticky bottom-0 -mx-4 border-t border-line bg-white/95 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:hidden">
          <div className="mx-auto max-w-md">{actions}</div>
        </div>
      )}
    </div>
  );
}

/* --- Conversation, every word coloured by how clearly it was said ---------------------- */

/** The conversation line by line: your words coloured, tap one to hear it; replay your voice. */
export function ReportTranscript({
  turns,
  persona,
  onSpeak,
  highlight = null,
}: {
  turns: AiConversationTurn[];
  persona: ScenarioPersona;
  onSpeak: (text: string) => void;
  /** What the learner picked under "Work on next": its words / line stand out. */
  highlight?: { phone?: string; excerpt?: string } | null;
}) {
  const { t } = useTranslation();
  // The learner's own recording plays through the app's one voice, so it never overlaps a spoken line.
  const owner = useId();
  const player = useSpeechPlayerState();
  const playingUrl =
    player.owner === owner && player.phase !== "idle" ? player.source : null;
  const [selected, setSelected] = useState<string | null>(null);
  const [onlyImprove, setOnlyImprove] = useState(false);

  useEffect(() => () => speechPlayer.stopIfOwner(owner), [owner]);

  const lines = turns.filter(
    (t) =>
      t.role === "assistant" ||
      (t.content && t.content !== "[No speech detected]"),
  );
  const needsWork = (turn: AiConversationTurn) =>
    turn.role === "user" &&
    (!!turn.feedback?.correctedSentence ||
      !!turn.feedback?.words?.some(isWeak));
  const improveCount = lines.filter(needsWork).length;
  const hasColour = lines.some(
    (t) => t.role === "user" && !!t.feedback?.words?.length,
  );
  const shown = onlyImprove ? lines.filter(needsWork) : lines;
  const excerpt = highlight?.excerpt?.trim().toLowerCase();

  const playUserAudio = (url: string) => {
    if (playingUrl === url) {
      speechPlayer.stopIfOwner(owner);
      return;
    }
    speechPlayer.speak({ owner, url, label: null });
  };

  if (lines.length === 0) return null;

  return (
    <section
      aria-label={t("studentHome:report.yourConversation", "Your conversation")}
      className="overflow-hidden rounded-2xl border border-line bg-white"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h2 className="text-lg font-semibold text-ink">
            {t("studentHome:report.yourConversation", "Your conversation")}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            {t("studentHome:report.recordingRetention")}
          </p>
        </div>
        {improveCount > 0 && (
          <div
            role="group"
            aria-label="Show lines"
            className="inline-flex gap-0.5 rounded-xl border border-line bg-brand-50 p-1"
          >
            {[
              {
                value: false,
                label: t("studentHome:report.allLines", "All lines"),
              },
              {
                value: true,
                label: `${t("studentHome:report.toImprove", "To improve")} · ${improveCount}`,
              },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={onlyImprove === option.value}
                onClick={() => setOnlyImprove(option.value)}
                className={cn(
                  "min-h-9 cursor-pointer rounded-lg px-3.5 text-sm font-semibold transition-colors",
                  onlyImprove === option.value
                    ? "bg-white text-brand-800 ring-1 ring-inset ring-brand-200"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </header>

      <p className="flex flex-wrap items-center gap-x-3 gap-y-2 border-y border-line bg-surface-2 px-5 py-2.5 text-sm text-ink-muted">
        {hasColour ? (
          <>
            {/* The labels are drawn exactly like the marked words in the lines below, so the key needs no swatch. */}
            <span className={cn(WORD_STYLE.warning, "pointer-events-none")}>
              {t("studentHome:report.almostThere", "Almost there")}
            </span>
            <span className={cn(WORD_STYLE.bad, "pointer-events-none")}>
              {t("studentHome:report.needsWork", "Needs work")}
            </span>
            <span className="inline-flex min-w-0 items-center gap-1.5 sm:ml-auto">
              <Pointer size={15} className="shrink-0" aria-hidden />
              {t(
                "studentHome:report.tapWordHint",
                "Tap a marked word to hear it and see why",
              )}
            </span>
          </>
        ) : (
          <span>
            {t(
              "studentHome:report.noWordScores",
              "Word scores appear when your voice was measured.",
            )}
          </span>
        )}
      </p>

      <ol className="divide-y divide-line">
        {shown.map((turn, index) => {
          const isAi = turn.role === "assistant";
          const feedback = isAi ? null : turn.feedback;
          const turnKey = turn.id || String(index);
          const tokens = isAi
            ? null
            : colourLine(turn.content, feedback?.words);
          const picked = tokens?.find(
            (t) => t.word && selected === `${turnKey}:${t.index}`,
          )?.word;
          const lineFocused =
            !isAi && !!excerpt && turn.content.toLowerCase().includes(excerpt);
          return (
            <li
              key={turnKey}
              className={cn(
                "flex items-start gap-3 px-5 py-4 transition-colors",
                lineFocused && "bg-brand-50/70",
              )}
            >
              <span
                className={cn(
                  "w-12 shrink-0 pt-0.5 text-sm font-semibold sm:w-14",
                  isAi ? "text-brand-800" : "text-ink",
                )}
              >
                {isAi ? persona.name : t("studentHome:report.you", "You")}
              </span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <p
                  className={cn(
                    "text-[17px] leading-relaxed",
                    isAi ? "text-ink-muted" : "text-ink",
                  )}
                >
                  {tokens
                    ? tokens.map((token, i) => {
                      const key = `${turnKey}:${token.index}`;
                      if (!token.word || !isWeak(token.word)) {
                        return <span key={i}>{token.text}</span>;
                      }
                      const inFocus =
                        !!highlight?.phone &&
                        !!token.word.phones?.some(
                          (p) =>
                            p.phone === highlight.phone &&
                            p.status !== "good",
                        );
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() =>
                            setSelected((cur) => (cur === key ? null : key))
                          }
                          aria-pressed={selected === key}
                          aria-label={`${token.text}: ${token.word.status === "bad" ? "needs work" : "almost there"}, ${token.word.score} out of 100`}
                          className={cn(
                            "cursor-pointer rounded px-0.5 text-inherit transition-colors",
                            WORD_STYLE[
                            token.word.status as "warning" | "bad"
                            ],
                            inFocus && "ring-2 ring-brand-600",
                            selected === key &&
                            "outline outline-2 outline-offset-2 outline-brand-600",
                          )}
                        >
                          {token.text}
                        </button>
                      );
                    })
                    : turn.content}
                </p>
                {picked && <WordDetail word={picked} onSpeak={onSpeak} />}
                {feedback?.correctedSentence && (
                  <div className="mt-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs sm:text-sm shadow-2xs">
                    <div className="flex items-center gap-1.5 font-bold text-emerald-900">
                      <Sparkles size={14} className="text-emerald-600" />
                      <span>
                        {t(
                          "studentHome:report.suggestedExpression",
                          "Suggested Native Expression:",
                        )}
                      </span>
                    </div>
                    <p className="mt-1 font-semibold text-slate-800 text-[15px]">
                      &ldquo;{feedback.correctedSentence}&rdquo;
                    </p>
                    {feedback.grammarNote && (
                      <p className="mt-1.5 text-xs text-slate-600 leading-relaxed border-t border-emerald-200/50 pt-1.5">
                        {feedback.grammarNote}
                      </p>
                    )}
                  </div>
                )}
              </div>
              {isAi ? (
                <button
                  type="button"
                  onClick={() => onSpeak(turn.content)}
                  aria-label={`Listen to ${persona.name}`}
                  className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-brand-700 transition-colors hover:bg-brand-50"
                >
                  <Volume2 size={16} aria-hidden />
                </button>
              ) : (
                turn.audioUrl && (
                  <button
                    type="button"
                    onClick={() => playUserAudio(turn.audioUrl!)}
                    aria-label="Listen to your voice"
                    aria-pressed={playingUrl === turn.audioUrl}
                    className={cn(
                      "grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-brand-700 transition-colors hover:bg-brand-50",
                      playingUrl === turn.audioUrl &&
                      "animate-pulse bg-brand-100",
                    )}
                  >
                    <Headphones size={16} aria-hidden />
                  </button>
                )
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------
 * Right after a call: the report as a full page.
 * ---------------------------------------------------------------------------------------- */

interface AiSessionReportViewProps {
  summary: AiSessionSummary;
  turns: AiConversationTurn[];
  scenario?: Partial<AiScenarioPreset> | null;
  session?: AiPracticeSession | null;
  onPracticeMistakes?: (sessionId: number, mode: WorkoutMode) => void;
  onRestartSession: () => void;
  onChangeTopic: () => void;
  onBackToSpeakingHub: () => void;
  onSpeak: (text: string) => void;
  fixItCount?: number;
  onStartFixIt?: () => void;
}

export function AiSessionReportView({
  summary,
  turns,
  scenario,
  session,
  onPracticeMistakes,
  onRestartSession,
  onChangeTopic,
  onBackToSpeakingHub,
  onSpeak,
  fixItCount = 0,
  onStartFixIt,
}: AiSessionReportViewProps) {
  const { t, i18n } = useTranslation();
  const persona = getScenarioPersona(scenario);

  if (summary.isAbandoned) {
    return (
      <div className="flex h-full flex-1 flex-col items-center justify-center bg-canvas p-6 text-center">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-white p-8">
          <div className="mx-auto grid size-14 place-items-center rounded-full bg-slate-100 text-ink-muted">
            <AlertCircle size={28} aria-hidden />
          </div>
          <h2 className="text-lg font-semibold text-ink">
            {t("studentHome:report.callEndedEarly", "Call ended early")}
          </h2>
          <p className="text-sm leading-relaxed text-ink-muted">
            {t(
              "studentHome:report.callEndedEarlyDesc",
              "Nothing was said in this call, so there is no report. Start again whenever you are ready.",
            )}
          </p>
          <div className="flex flex-col items-center justify-center gap-2 pt-2 sm:flex-row">
            <Button
              variant="secondary"
              onClick={onChangeTopic}
              className="w-full sm:w-auto"
            >
              {t("studentHome:report.chooseTopic", "Choose topic")}
            </Button>
            <Button
              variant="primary"
              onClick={onRestartSession}
              className="w-full sm:w-auto"
            >
              {t("studentHome:report.startSpeaking", "Start speaking")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-1 flex-col overflow-y-auto bg-canvas">
      <header className="sticky top-0 z-20 flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-white/95 px-4 backdrop-blur-md sm:px-6">
        <Button variant="ghost" size="sm" onClick={onBackToSpeakingHub}>
          ← {t("studentHome:report.speaking", "Speaking")}
        </Button>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={onChangeTopic}>
            {t("studentHome:report.changeTopic", "Change topic")}
          </Button>
          <Button variant="primary" size="sm" onClick={onRestartSession}>
            {t("studentHome:report.callAgain", "Call again")}
          </Button>
        </div>
      </header>

      {/* The same width as the rest of the student area, so a wide screen is not two empty margins. */}
      <main className="mx-auto w-full max-w-6xl px-4 py-6 pb-12 sm:px-6 sm:py-8 lg:px-8 xl:max-w-[1400px] 2xl:max-w-[1680px]">
        <AiSessionReportBody
          summary={summary}
          turns={turns}
          persona={persona}
          title={
            scenario?.title ||
            (session
              ? scenarioDisplayTitle(session.scenarioId, session.scenarioTitle, i18n.language.startsWith("vi"))
              : "Your call")
          }
          level={session?.cefrLevel}
          isFreeChat={isFreeChatId(session?.scenarioId ?? scenario?.id)}
          onSpeak={onSpeak}
          fixItCount={fixItCount}
          onStartFixIt={onStartFixIt}
          onPracticeMistakes={
            onPracticeMistakes
              ? () => onPracticeMistakes(summary.sessionId, "adaptive_mix")
              : undefined
          }
        />
      </main>
    </div>
  );
}
