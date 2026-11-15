import { useState } from "react";
import { ArrowLeft, BookOpen, Ear, Mic2, PenLine } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { chunkyPrimary } from "@/components/common/WelcomeIntro";
import { PhinBubble } from "./PhinBubble";

const SKILLS = [
  { key: "speaking", icon: Mic2 },
  { key: "listening", icon: Ear },
  { key: "reading", icon: BookOpen },
  { key: "writing", icon: PenLine },
] as const;
const MINUTES = [5, 10, 15, 20] as const;

type Skill = (typeof SKILLS)[number]["key"];

/**
 * A short warm-up where Phin asks two questions and sketches a plan, in the
 * spirit of a first-run language-app onboarding. Nothing is saved: accounts
 * come from the school, so the plan ends with signing in.
 */
export default function PhinOnboarding() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [skill, setSkill] = useState<Skill | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const total = 3;

  const phinLine =
    step === 0
      ? skill
        ? t(`public:onboarding.skillReply.${skill}`)
        : t("public:onboarding.q1")
      : step === 1
        ? minutes
          ? t("public:onboarding.minutesReply", { minutes, week: minutes * 7 })
          : t("public:onboarding.q2")
        : t("public:onboarding.planLine");

  const tile = (selected: boolean) =>
    cn(
      "flex min-h-[64px] items-center gap-3 rounded-2xl border-2 border-b-[5px] px-4 text-left text-[15px] font-bold transition-[transform,border-color,background-color] active:translate-y-[2px] active:border-b-2 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand-600",
      selected
        ? "border-brand-500 bg-brand-50 text-brand-900"
        : "border-slate-200 bg-white text-ink hover:bg-slate-50",
    );

  return (
    <section
      id="phin-start"
      className="scroll-mt-6 bg-gradient-to-b from-transparent via-brand-50/70 to-transparent py-20 max-sm:py-14"
    >
      <div className="mx-auto w-[min(820px,calc(100%-32px))]">
        <h2 className="m-0 text-center text-[clamp(28px,3.4vw,42px)] font-black tracking-[-0.03em] text-brand-950">
          {t("public:onboarding.title")}
        </h2>
        <p className="mx-auto mb-0 mt-3 max-w-[520px] text-center text-ink-muted">
          {t("public:onboarding.intro")}
        </p>

        <div className="mt-10 rounded-[28px] border border-brand-900/10 bg-white p-6 shadow-[0_24px_60px_rgba(7,59,102,0.12)] sm:p-8">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0}
              aria-label={t("public:onboarding.back")}
              className="grid size-10 shrink-0 place-items-center rounded-xl border-0 bg-transparent text-ink-muted hover:bg-slate-100 disabled:invisible"
            >
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
            <div
              className="h-4 flex-1 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={total}
              aria-valuenow={step + 1}
              aria-label={t("public:onboarding.step", { n: step + 1, total })}
            >
              <div
                className="h-full rounded-full bg-accent-500 transition-[width] duration-500"
                style={{ width: `${((step + 1) / total) * 100}%` }}
              >
                <span className="ml-2 mt-1 block h-1 w-1/3 rounded-full bg-white/40" />
              </div>
            </div>
          </div>

          <div className="mt-7 flex items-end gap-3 max-sm:flex-col max-sm:items-start">
            <DolphinMascot
              size={130}
              swim
              mood={step === 2 ? "excited" : "happy"}
              className="shrink-0"
            />
            <PhinBubble
              key={phinLine}
              text={phinLine}
              className="mb-6 flex-1 max-sm:mb-0"
            />
          </div>

          {step === 0 && (
            <div
              className="mt-6 grid gap-3 sm:grid-cols-2"
              role="radiogroup"
              aria-label={t("public:onboarding.q1")}
            >
              {SKILLS.map(({ key, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={skill === key}
                  onClick={() => setSkill(key)}
                  className={tile(skill === key)}
                >
                  <span className="grid size-10 place-items-center rounded-xl bg-brand-100 text-brand-700">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  {t(`public:onboarding.skills.${key}`)}
                </button>
              ))}
            </div>
          )}

          {step === 1 && (
            <div
              className="mt-6 grid gap-3 sm:grid-cols-2"
              role="radiogroup"
              aria-label={t("public:onboarding.q2")}
            >
              {MINUTES.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={minutes === m}
                  onClick={() => setMinutes(m)}
                  className={cn(tile(minutes === m), "justify-between")}
                >
                  <span>
                    {t("public:onboarding.minutesOption", { count: m })}
                  </span>
                  <span className="text-sm font-semibold text-ink-subtle">
                    {t(`public:onboarding.pace.${m}`)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {step === 2 && skill && minutes && (
            <dl className="mt-6 grid gap-3 sm:grid-cols-3">
              {[
                [
                  t("public:onboarding.planSkill"),
                  t(`public:onboarding.skills.${skill}`),
                ],
                [
                  t("public:onboarding.planMinutes"),
                  t("public:onboarding.minutesOption", { count: minutes }),
                ],
                [
                  t("public:onboarding.planWeek"),
                  t("public:onboarding.minutesOption", { count: minutes * 7 }),
                ],
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl bg-brand-50 p-4">
                  <dt className="text-xs font-bold text-brand-700">{label}</dt>
                  <dd className="m-0 mt-1 text-lg font-black text-brand-950">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          <div className="mt-8 flex justify-end">
            <div className="w-full sm:w-64">
              {step < 2 ? (
                <button
                  type="button"
                  className={cn(
                    chunkyPrimary,
                    "disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none",
                  )}
                  disabled={step === 0 ? !skill : !minutes}
                  onClick={() => setStep((s) => s + 1)}
                >
                  {t("public:onboarding.continue")}
                </button>
              ) : (
                <button
                  type="button"
                  className={chunkyPrimary}
                  onClick={() => navigate("/login")}
                >
                  {t("public:onboarding.planCta")}
                </button>
              )}
            </div>
          </div>
          {step === 2 && (
            <p className="mb-0 mt-3 text-right text-xs text-ink-subtle">
              {t("public:accountNote")}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
