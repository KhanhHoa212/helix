import { useState } from "react";
import {
  Check,
  MessageSquareQuote,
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

interface Word {
  word: string;
  ipa: string;
  example: string;
}

/** Everyday words a beginner meets in class; one per day. */
const WORDS: Word[] = [
  {
    word: "curious",
    ipa: "/ˈkjʊə.ri.əs/",
    example: "Phin is curious about every new word.",
  },
  {
    word: "improve",
    ipa: "/ɪmˈpruːv/",
    example: "Practising every day helps you improve fast.",
  },
  {
    word: "confident",
    ipa: "/ˈkɒn.fɪ.dənt/",
    example: "She felt confident before her speaking test.",
  },
  {
    word: "schedule",
    ipa: "/ˈʃedʒ.uːl/",
    example: "Check your schedule for the next lesson.",
  },
  {
    word: "deadline",
    ipa: "/ˈded.laɪn/",
    example: "The deadline for this essay is Friday.",
  },
  {
    word: "explain",
    ipa: "/ɪkˈspleɪn/",
    example: "Can you explain this grammar rule again?",
  },
  {
    word: "progress",
    ipa: "/ˈprəʊ.ɡres/",
    example: "Look at the progress you made this month.",
  },
  {
    word: "achieve",
    ipa: "/əˈtʃiːv/",
    example: "You can achieve your goal step by step.",
  },
  {
    word: "mistake",
    ipa: "/mɪˈsteɪk/",
    example: "Every mistake is a chance to learn.",
  },
  {
    word: "fluent",
    ipa: "/ˈfluː.ənt/",
    example: "He wants to be fluent in English.",
  },
  {
    word: "review",
    ipa: "/rɪˈvjuː/",
    example: "Review your notes after each class.",
  },
  {
    word: "attend",
    ipa: "/əˈtend/",
    example: "Please attend the lesson on time.",
  },
  {
    word: "encourage",
    ipa: "/ɪnˈkʌr.ɪdʒ/",
    example: "Our mentor always encourages us to speak.",
  },
  {
    word: "vocabulary",
    ipa: "/vəˈkæb.jə.lər.i/",
    example: "Reading builds your vocabulary.",
  },
];

/** Flash card that turns over on click: the word on the front, meaning and example on the back. */
export function WordOfDayTile({ dayIndex }: { dayIndex: number }) {
  const { t } = useTranslation("studentHome");
  const [flipped, setFlipped] = useState(false);
  const item = WORDS[((dayIndex % WORDS.length) + WORDS.length) % WORDS.length];
  const meaning = t(`words.${item.word}`, { defaultValue: item.word });
  return (
    <section className="word-card relative min-h-[212px] [perspective:1200px]">
      <style>{`
        .word-card .faces{transform-style:preserve-3d;transition:transform .7s cubic-bezier(.3,1.3,.5,1)}
        .word-card .face{backface-visibility:hidden;-webkit-backface-visibility:hidden}
        .word-card .back{transform:rotateY(180deg)}
        .word-card .faces.is-flipped{transform:rotateY(180deg)}
        @media (prefers-reduced-motion:reduce){.word-card .faces{transition:none}}
      `}</style>
      <button
        type="button"
        onClick={() => setFlipped((value) => !value)}
        aria-pressed={flipped}
        aria-label={flipped ? t("wordHide") : t("wordReveal")}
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
            <span className="text-[13px] font-medium text-[var(--blue-100)]">
              {t("wordTitle")}
            </span>
            <span>
              <span className="block text-[32px] font-extrabold leading-none tracking-tight">
                {item.word}
              </span>
              <span className="mt-1 block text-sm text-[var(--blue-100)]">
                {item.ipa}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/90">
              <RotateCw size={13} aria-hidden="true" />
              {t("wordReveal")}
            </span>
          </span>
          <span className="face back absolute inset-0 flex flex-col justify-between rounded-[22px] border border-[var(--blue-100)] bg-white p-5 text-ink">
            <span className="text-[13px] font-semibold text-[var(--blue-700)]">
              {item.word}
            </span>
            <span>
              <span className="block text-lg font-bold leading-snug">
                {meaning}
              </span>
              <span className="mt-2 block text-[13px] italic leading-snug text-ink-muted">
                “{item.example}”
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--blue-700)]">
              <RotateCw size={13} aria-hidden="true" />
              {t("wordHide")}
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
