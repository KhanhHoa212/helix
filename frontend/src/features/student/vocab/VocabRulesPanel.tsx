import {
  BookOpen,
  HelpCircle,
  ShieldCheck,
  Trophy,
  Wallet,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import type { VocabRules } from "./vocabTypes";

const FALLBACK_RULES: VocabRules = {
  studyCoinsPerMinute: 2,
  maxStudyMinutesPerLessonPerDay: 10,
  coinsPerCorrect: 3,
  passPercent: 80,
  passBonus: 10,
  perfectBonus: 10,
  maxTestCoins: 50,
};

/** The game rules in four plain cards, with the exact numbers the server uses. */
export function VocabRulesGrid({
  rules = FALLBACK_RULES,
}: {
  rules?: VocabRules;
}) {
  const { t } = useTranslation("vocab");
  const r = rules;
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <RuleCard
        tone="sky"
        icon={<BookOpen className="h-5 w-5" />}
        title={t("rules.study.title")}
        lines={[
          t("rules.study.rate", { coins: r.studyCoinsPerMinute }),
          t("rules.study.active"),
          t("rules.study.cap", {
            minutes: r.maxStudyMinutesPerLessonPerDay,
            coins: r.maxStudyMinutesPerLessonPerDay * r.studyCoinsPerMinute,
          }),
        ]}
      />
      <RuleCard
        tone="emerald"
        icon={<Trophy className="h-5 w-5" />}
        title={t("rules.test.title")}
        lines={[
          t("rules.test.correct", { coins: r.coinsPerCorrect }),
          t("rules.test.pass", { percent: r.passPercent, coins: r.passBonus }),
          t("rules.test.perfect", {
            coins: r.perfectBonus,
            max: r.maxTestCoins,
          }),
        ]}
      />
      <RuleCard
        tone="violet"
        icon={<ShieldCheck className="h-5 w-5" />}
        title={t("rules.fair.title")}
        lines={[
          t("rules.fair.perfectLock"),
          t("rules.fair.topUp"),
          t("rules.fair.tooFast"),
        ]}
      />
      <RuleCard
        tone="amber"
        icon={<Wallet className="h-5 w-5" />}
        title={t("rules.wallet.title")}
        lines={[
          t("rules.wallet.instant"),
          t("rules.wallet.pending"),
          t("rules.wallet.unlimited"),
        ]}
      />
    </div>
  );
}

const TONES = {
  sky: "from-sky-50 to-white text-sky-700 ring-sky-100",
  emerald: "from-emerald-50 to-white text-emerald-700 ring-emerald-100",
  violet: "from-violet-50 to-white text-violet-700 ring-violet-100",
  amber: "from-amber-50 to-white text-amber-700 ring-amber-100",
} as const;

function RuleCard({
  tone,
  icon,
  title,
  lines,
}: {
  tone: keyof typeof TONES;
  icon: ReactNode;
  title: string;
  lines: string[];
}) {
  return (
    <article
      className={`rounded-2xl bg-gradient-to-b p-4 ring-1 ${TONES[tone]}`}
    >
      <h3 className="flex items-center gap-2 font-black">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-white shadow-sm">
          {icon}
        </span>
        {title}
      </h3>
      <ul className="mt-3 space-y-2 text-sm text-slate-700">
        {lines.map((line) => (
          <li key={line} className="flex gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-60" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

/** A "How it works" button that opens the same rules anywhere in the game. */
export function VocabRulesButton({
  rules,
  className,
}: {
  rules?: VocabRules;
  className?: string;
}) {
  const { t } = useTranslation("vocab");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ??
          "inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-sm font-bold text-white hover:bg-white/30"
        }
      >
        <HelpCircle className="h-4 w-4" /> {t("rules.button")}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t("rules.title")}
        description={t("rules.intro")}
        size="lg"
      >
        <VocabRulesGrid rules={rules} />
      </Modal>
    </>
  );
}
