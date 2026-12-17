import {
  ArrowRight,
  Check,
  HeartHandshake,
  Infinity as InfinityIcon,
  Loader2,
  MessagesSquare,
  Mic,
  RotateCcw,
  Target,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import {
  FREE_CHAT_OPENERS,
  freeChatWith,
  type FreeChatOpener,
} from "../data/freeChat";
import type {
  AiScenarioPreset,
  StudentAiPracticeSessionSummary,
} from "../types";

interface FreeChatPanelProps {
  /** The learner's unfinished free chat, if there is one: it can be resumed. */
  unfinished?: StudentAiPracticeSessionSummary | null;
  /** True while a free chat is the live call (the lobby is open over it). */
  isCurrent?: boolean;
  isLoading?: boolean;
  onStart: (scenario: AiScenarioPreset, options?: { forceNew?: boolean }) => void;
}

const FREEDOMS: {
  key: "noTopic" | "noGoals" | "noLimit" | "noScore";
  icon: LucideIcon;
}[] = [
  { key: "noTopic", icon: MessagesSquare },
  { key: "noGoals", icon: Target },
  { key: "noLimit", icon: InfinityIcon },
  { key: "noScore", icon: Trophy },
];

const HOW_IT_WORKS = ["how1", "how2", "how3", "how4"] as const;

/**
 * The free chat tab of the speaking lobby: a hero to start talking at once, a few ways to open the conversation
 * (the learner can still say anything after that), and how it differs from a topic call.
 */
export function FreeChatPanel({
  unfinished = null,
  isCurrent = false,
  isLoading = false,
  onStart,
}: FreeChatPanelProps) {
  const { t } = useTranslation();
  const turns = unfinished ? Math.floor(unfinished.turnsCount / 2) : 0;

  const startWith = (opener?: FreeChatOpener) =>
    // A chosen way to begin is a new chat; only "Resume" picks the old one up again.
    onStart(freeChatWith(opener), { forceNew: true });

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      <div className="min-w-0 space-y-5 lg:col-span-7">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-[22px] border border-sky-200/80 bg-gradient-to-br from-white via-sky-50/50 to-indigo-50/40 p-5 shadow-[0_1px_3px_rgb(8,46,79,0.04),0_10px_24px_rgb(8,46,79,0.05)] sm:p-7">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-gradient-to-br from-sky-200/50 to-indigo-200/30 blur-3xl"
          />
          <div className="relative space-y-5">
            <div className="flex items-start gap-4">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-sky-100 text-sky-700 shadow-2xs">
                <MessagesSquare size={28} aria-hidden />
              </span>
              <div className="min-w-0 space-y-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-white/80 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-sky-900">
                  {t("studentHome:freeChat.badge")}
                </span>
                <h2 className="text-xl font-extrabold leading-snug tracking-tight text-slate-900 sm:text-2xl">
                  {t("studentHome:freeChat.title")}
                </h2>
                <p className="max-w-xl text-sm leading-relaxed text-slate-600">
                  {t("studentHome:freeChat.subtitle")}
                </p>
              </div>
            </div>

            <ul className="flex flex-wrap gap-2" aria-label={t("studentHome:freeChat.freedomsLabel")}>
              {FREEDOMS.map(({ key, icon: Icon }) => (
                <li
                  key={key}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/90 px-3 py-1 text-xs font-bold text-slate-700 shadow-2xs"
                >
                  <Icon size={13} className="text-sky-600" aria-hidden />
                  {t(`studentHome:freeChat.${key}`)}
                </li>
              ))}
            </ul>

            {unfinished ? (
              <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                    <span
                      className="size-2 rounded-full bg-emerald-500 animate-pulse"
                      aria-hidden
                    />
                    {t("studentHome:freeChat.unfinishedTitle")}
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-800/80">
                    {t("studentHome:freeChat.unfinishedBody", { count: turns })}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="primary"
                    icon={isLoading ? Loader2 : Mic}
                    disabled={isLoading}
                    onClick={() => onStart(freeChatWith())}
                    className="cursor-pointer rounded-xl px-4 py-2 text-xs font-bold shadow-xs"
                  >
                    {t("studentHome:freeChat.resume")}
                  </Button>
                  <Button
                    variant="ghost"
                    icon={RotateCcw}
                    disabled={isLoading}
                    onClick={() => startWith()}
                    className="cursor-pointer rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900"
                  >
                    {t("studentHome:freeChat.startNew")}
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                variant="primary"
                icon={isLoading ? Loader2 : ArrowRight}
                disabled={isLoading}
                onClick={() => isCurrent ? startWith() : onStart(freeChatWith())}
                className="cursor-pointer rounded-xl px-5 py-2.5 text-sm font-bold shadow-sm"
              >
                {isLoading
                  ? t("studentHome:roleplay.hero.starting")
                  : isCurrent
                    ? t("studentHome:freeChat.startNew")
                    : t("studentHome:freeChat.startNow")}
              </Button>
            )}
          </div>
        </section>

        {/* Ways to begin */}
        <section aria-labelledby="free-chat-openers" className="space-y-3">
          <h3
            id="free-chat-openers"
            className="text-xs font-extrabold uppercase tracking-wider text-slate-500"
          >
            {t("studentHome:freeChat.openersTitle")}
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FREE_CHAT_OPENERS.map((opener) => {
              const Icon = opener.icon;
              return (
                <button
                  key={opener.id}
                  type="button"
                  disabled={isLoading}
                  onClick={() => startWith(opener)}
                  className={cn(
                    "group flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--blue-100)] bg-white p-4 text-left shadow-2xs transition-all duration-200",
                    "hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-[0_4px_16px_rgb(8,46,79,0.08)] disabled:cursor-not-allowed disabled:opacity-60",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
                  )}
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700 transition-colors group-hover:bg-sky-100">
                    <Icon size={20} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-extrabold text-slate-900 group-hover:text-brand-700">
                      {t(`studentHome:freeChat.openers.${opener.id}.title`)}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
                      {t(`studentHome:freeChat.openers.${opener.id}.desc`)}
                    </span>
                  </span>
                  <ArrowRight
                    size={15}
                    className="mt-1 shrink-0 text-slate-300 transition-all group-hover:translate-x-0.5 group-hover:text-brand-600"
                    aria-hidden
                  />
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* How it works */}
      <aside className="min-w-0 space-y-4 lg:col-span-5">
        <section className="space-y-4 rounded-[22px] border border-[var(--blue-100)] bg-white p-5 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]">
          <header className="flex items-center gap-2">
            <HeartHandshake size={16} className="text-brand-600" aria-hidden />
            <h3 className="text-sm font-bold text-ink">
              {t("studentHome:freeChat.howTitle")}
            </h3>
          </header>
          <ul className="space-y-3">
            {HOW_IT_WORKS.map((key) => (
              <li key={key} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700">
                  <Check size={12} strokeWidth={3} aria-hidden />
                </span>
                <span>{t(`studentHome:freeChat.${key}`)}</span>
              </li>
            ))}
          </ul>
          <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600">
            {t("studentHome:freeChat.privacyNote")}
          </p>
        </section>
      </aside>
    </div>
  );
}
