import {
  BookOpen,
  HelpCircle,
  ShieldCheck,
  Trophy,
  Wallet,
} from "lucide-react";
import { useState, type ComponentType, type SVGProps } from "react";
import { Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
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

/** The rules as one quiet panel of four columns, using the numbers the server uses. */
export function VocabRulesGrid({
  rules = FALLBACK_RULES,
}: {
  rules?: VocabRules;
}) {
  const { t } = useTranslation("vocab");
  const r = rules;
  const columns: {
    icon: ComponentType<SVGProps<SVGSVGElement>>;
    title: string;
    figure: string;
    lines: string[];
  }[] = [
    {
      icon: BookOpen,
      title: t("rules.study.title"),
      figure: t("stats.studyValue", { coins: r.studyCoinsPerMinute }),
      lines: [
        t("rules.study.active"),
        t("rules.study.cap", {
          minutes: r.maxStudyMinutesPerLessonPerDay,
          coins: r.maxStudyMinutesPerLessonPerDay * r.studyCoinsPerMinute,
        }),
      ],
    },
    {
      icon: Trophy,
      title: t("rules.test.title"),
      figure: t("stats.testValue", { coins: r.maxTestCoins }),
      lines: [
        t("rules.test.correct", { coins: r.coinsPerCorrect }),
        t("rules.test.pass", { percent: r.passPercent, coins: r.passBonus }),
        t("rules.test.perfect", { coins: r.perfectBonus, max: r.maxTestCoins }),
      ],
    },
    {
      icon: ShieldCheck,
      title: t("rules.fair.title"),
      figure: t("rules.fair.figure"),
      lines: [
        t("rules.fair.perfectLock"),
        t("rules.fair.topUp"),
        t("rules.fair.tooFast"),
      ],
    },
    {
      icon: Wallet,
      title: t("rules.wallet.title"),
      figure: t("rules.wallet.figure"),
      lines: [
        t("rules.wallet.instant"),
        t("rules.wallet.pending"),
        t("rules.wallet.unlimited"),
      ],
    },
  ];
  return (
    <div className="grid overflow-hidden rounded-xl border border-line bg-white sm:grid-cols-2 xl:grid-cols-4">
      {columns.map(({ icon: Icon, title, figure, lines }, i) => (
        <article
          key={title}
          className={cn(
            "p-5",
            i > 0 && "border-t border-line sm:border-t-0",
            i % 2 === 1 && "sm:border-l",
            i >= 2 && "sm:border-t xl:border-t-0",
            i === 2 && "xl:border-l",
          )}
        >
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-muted">
            <Icon className="h-4 w-4 text-ink-subtle" aria-hidden />
            {title}
          </h3>
          <p className="mt-2 text-xl font-bold text-ink">{figure}</p>
          <ul className="mt-3 space-y-1.5 text-sm leading-snug text-ink-muted">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}

/** A "Rules" button that opens the same panel anywhere in the game. */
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
      <button type="button" onClick={() => setOpen(true)} className={className}>
        <HelpCircle className="h-4 w-4" aria-hidden /> {t("rules.button")}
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
