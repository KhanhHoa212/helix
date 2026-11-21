import { useState } from "react";
import {
  Check,
  MessageSquareQuote,
  Quote,
  RotateCw,
  type LucideIcon,
} from "lucide-react";
import type { Assignment } from "@/features/assignments/types";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { tile } from "@/features/student/home/HomeTiles";

export interface Quest {
  key: string;
  icon: LucideIcon;
  title: string;
  done: number;
  goal: number;
}

/** This week's three goals, each drawn from the learner's real activity. */
export function QuestsTile({ quests }: { quests: Quest[] }) {
  const { t } = useTranslation("studentHome");
  const finished = quests.filter((q) => q.goal > 0 && q.done >= q.goal).length;
  return (
    <section className={cn(tile, "flex flex-col p-5")}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="m-0 text-base font-bold text-ink">{t("questsTitle")}</h2>
        <span className="text-xs font-semibold tabular-nums text-[var(--blue-700)]">
          {t("questsDone", { done: finished, total: quests.length })}
        </span>
      </div>
      <ul className="m-0 mt-3 grid list-none gap-3 p-0">
        {quests.map(({ key, icon: Icon, title, done, goal }) => {
          const complete = goal > 0 && done >= goal;
          const ratio = goal > 0 ? Math.min(done / goal, 1) : 0;
          return (
            <li key={key} className="flex items-center gap-3">
              <span
                className={cn(
                  "grid h-10 w-10 shrink-0 place-items-center rounded-xl transition-colors",
                  complete
                    ? "bg-[radial-gradient(circle_at_35%_30%,#fff,#dceefd_45%,#7fc6f7)] text-[var(--blue-800)]"
                    : "bg-[var(--orange-100)] text-[var(--orange-600)]",
                )}
              >
                {complete ? (
                  <Check size={18} strokeWidth={3} aria-hidden="true" />
                ) : (
                  <Icon size={18} aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={cn(
                      "truncate text-[13px] font-semibold",
                      complete ? "text-ink-muted" : "text-ink",
                    )}
                  >
                    {title}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-ink-muted">
                    {goal > 0 ? `${Math.min(done, goal)}/${goal}` : "—"}
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--blue-50)]">
                  <div
                    className={cn(
                      "quest-fill h-full rounded-full",
                      complete
                        ? "bg-[var(--blue-400)]"
                        : "bg-[linear-gradient(90deg,#ffb48f,var(--orange-500))]",
                    )}
                    style={{ width: `${ratio * 100}%` }}
                  />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <style>{`
        @media (prefers-reduced-motion:no-preference){
          .quest-fill{transform-origin:left;animation:quest-fill 1s cubic-bezier(.2,.8,.3,1) .5s both}
        }
        @keyframes quest-fill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
      `}</style>
    </section>
  );
}

interface DailyQuote {
  key: string;
  quote: string;
  author: string;
}

/** Inspiring study & growth quotes rotated deterministically by day. */
const DAILY_QUOTES: DailyQuote[] = [
  {
    key: "roosevelt",
    quote: "Believe you can and you're halfway there.",
    author: "Theodore Roosevelt",
  },
  {
    key: "mandela",
    quote: "It always seems impossible until it's done.",
    author: "Nelson Mandela",
  },
  {
    key: "einstein",
    quote: "A person who never made a mistake never tried anything new.",
    author: "Albert Einstein",
  },
  {
    key: "confucius",
    quote: "It does not matter how slowly you go as long as you do not stop.",
    author: "Confucius",
  },
  {
    key: "laoTzu",
    quote: "The journey of a thousand miles begins with a single step.",
    author: "Lao Tzu",
  },
  {
    key: "twain",
    quote: "The secret of getting ahead is getting started.",
    author: "Mark Twain",
  },
  {
    key: "king",
    quote:
      "Take the first step in faith. You don't have to see the whole staircase.",
    author: "Martin Luther King Jr.",
  },
  {
    key: "keller",
    quote: "Alone we can do so little; together we can do so much.",
    author: "Helen Keller",
  },
  {
    key: "franklin",
    quote:
      "Tell me and I forget, teach me and I remember, involve me and I learn.",
    author: "Benjamin Franklin",
  },
  {
    key: "eleanor",
    quote:
      "The future belongs to those who believe in the beauty of their dreams.",
    author: "Eleanor Roosevelt",
  },
  {
    key: "gandhi",
    quote:
      "Live as if you were to die tomorrow. Learn as if you were to live forever.",
    author: "Mahatma Gandhi",
  },
  {
    key: "plato",
    quote: "The beginning is the most important part of the work.",
    author: "Plato",
  },
  {
    key: "wittgenstein",
    quote: "The limits of my language mean the limits of my world.",
    author: "Ludwig Wittgenstein",
  },
  {
    key: "james",
    quote: "Act as if what you do makes a difference. It does.",
    author: "William James",
  },
];

/** Flip card displaying a daily English quote on the front and its meaning/reflection on the back. */
export function QuoteOfDayTile({ dayIndex }: { dayIndex: number }) {
  const { t } = useTranslation("studentHome");
  const [flipped, setFlipped] = useState(false);
  const item =
    DAILY_QUOTES[
      ((dayIndex % DAILY_QUOTES.length) + DAILY_QUOTES.length) %
        DAILY_QUOTES.length
    ];
  const meaning = t(`quotes.${item.key}.meaning`, {
    defaultValue: item.quote,
  });
  const note = t(`quotes.${item.key}.note`, {
    defaultValue: "",
  });
  return (
    <section className="quote-card relative min-h-[212px] [perspective:1200px]">
      <style>{`
        .quote-card .faces{transform-style:preserve-3d;transition:transform .7s cubic-bezier(.3,1.3,.5,1)}
        .quote-card .face{backface-visibility:hidden;-webkit-backface-visibility:hidden}
        .quote-card .back{transform:rotateY(180deg)}
        .quote-card .faces.is-flipped{transform:rotateY(180deg)}
        @media (prefers-reduced-motion:reduce){.quote-card .faces{transition:none}}
      `}</style>
      <button
        type="button"
        onClick={() => setFlipped((value) => !value)}
        aria-pressed={flipped}
        aria-label={flipped ? t("quoteHide") : t("quoteReveal")}
        className="absolute inset-0 rounded-[22px] text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue-700)]"
      >
        <span
          className={cn("faces relative block h-full", flipped && "is-flipped")}
        >
          <span className="face absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[22px] bg-[linear-gradient(150deg,var(--blue-500),var(--blue-700))] p-5 text-white">
            <span
              aria-hidden="true"
              className="absolute -bottom-10 -right-6 h-36 w-36 rounded-full border-[18px] border-white/10"
            />
            <span className="flex items-center justify-between gap-2 text-[13px] font-medium text-[var(--blue-100)]">
              <span>{t("quoteTitle")}</span>
              <Quote
                size={14}
                className="shrink-0 opacity-80"
                aria-hidden="true"
              />
            </span>
            <span className="my-1 block">
              <span className="line-clamp-3 block text-[17px] font-bold leading-snug tracking-tight text-white">
                “{item.quote}”
              </span>
              <span className="mt-1.5 block text-xs font-medium text-[var(--blue-100)]">
                — {item.author}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/90">
              <RotateCw size={13} aria-hidden="true" />
              {t("quoteReveal")}
            </span>
          </span>
          <span className="face back absolute inset-0 flex flex-col justify-between rounded-[22px] border border-[var(--blue-100)] bg-white p-5 text-ink">
            <span className="text-[13px] font-semibold text-[var(--blue-700)]">
              {item.author}
            </span>
            <span>
              <span className="line-clamp-3 block text-[15px] font-bold leading-snug text-ink">
                {meaning}
              </span>
              {note ? (
                <span className="mt-1.5 line-clamp-2 block text-[12px] leading-snug text-ink-muted">
                  {note}
                </span>
              ) : null}
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--blue-700)]">
              <RotateCw size={13} aria-hidden="true" />
              {t("quoteHide")}
            </span>
          </span>
        </span>
      </button>
    </section>
  );
}

/** The newest written feedback a mentor left on a returned assignment. */
export function MentorNoteTile({
  assignment,
  onOpen,
}: {
  assignment: Assignment | null;
  onOpen: (assignment: Assignment) => void;
}) {
  const { t } = useTranslation("studentHome");
  const grade = assignment?.currentSubmission?.currentGrade;
  return (
    <section className={cn(tile, "flex flex-col p-5")}>
      <div className="flex items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--blue-50)] text-[var(--blue-700)]">
          <MessageSquareQuote size={16} aria-hidden="true" />
        </span>
        <h2 className="m-0 text-base font-bold text-ink">
          {t("mentorNoteTitle")}
        </h2>
      </div>
      {assignment && grade ? (
        <>
          <blockquote className="m-0 mt-3 line-clamp-4 border-l-[3px] border-[var(--orange-500)] pl-3 text-[13px] leading-relaxed text-ink">
            {grade.feedback}
          </blockquote>
          <button
            type="button"
            onClick={() => onOpen(assignment)}
            className="mt-auto flex items-center justify-between gap-3 rounded-xl px-1 pt-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
          >
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold text-ink">
                {assignment.title}
              </span>
              <span className="block text-xs text-ink-muted">
                {t("mentorNoteScore", {
                  score: grade.score,
                  max: assignment.maxScore,
                })}
              </span>
            </span>
            <span className="shrink-0 text-[13px] font-semibold text-[var(--blue-700)]">
              {t("mentorNoteOpen")}
            </span>
          </button>
        </>
      ) : (
        <p className="m-0 mt-3 text-[13px] text-ink-muted">
          {t("mentorNoteEmpty")}
        </p>
      )}
    </section>
  );
}
