import { useTranslation } from "@/shared/i18n";
import {
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  ChartNoAxesCombined,
  LogIn,
  MessageCircle,
  Mic2,
  Sparkles,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import BrandLogo from "@/components/common/BrandLogo";
import LanguageSelector from "@/components/common/LanguageSelector";
import { formatNumber } from "@/shared/i18n/formatting";
import { buttonClassName } from "@/components/ui";

// The login backdrop shares the actual Welcome hero, not a second marketing mock.
export default function WelcomeIntro({
  decorative = false,
}: {
  decorative?: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const Heading = decorative ? "h2" : "h1";
  return (
    <>
      <header className="mx-auto flex min-h-[86px] w-[min(1480px,calc(100%-40px))] items-center gap-7 border-b border-brand-900/10 max-sm:w-[calc(100%-32px)]">
        <button
          type="button"
          className="border-0 bg-transparent p-0"
          onClick={() => navigate("/welcome")}
          aria-label={t("public:home")}
        >
          <BrandLogo />
        </button>
        <span className="mr-auto text-xs text-ink-subtle max-md:hidden">
          {t("public:tagline")}
        </span>
        {!decorative && <LanguageSelector />}
        <button
          type="button"
          className={buttonClassName({ variant: "secondary" })}
          onClick={() => navigate("/login")}
        >
          <LogIn size={17} />
          {t("auth:signIn")}
        </button>
      </header>

      <section className="mx-auto grid min-h-[650px] w-[min(1480px,calc(100%-40px))] grid-cols-[0.92fr_1.08fr] items-center gap-[clamp(40px,7vw,110px)] py-[72px] max-lg:grid-cols-1 max-sm:w-[calc(100%-32px)] max-sm:py-12">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-brand-700">
            {t("public:rhythm")}
          </span>
          <Heading className="my-6 text-[clamp(46px,6vw,84px)] font-black leading-[0.94] tracking-[-0.06em] text-brand-950">
            {t("public:confidence")}
            <br />
            <em className="not-italic text-accent-600">
              {t("public:conversation")}
            </em>
          </Heading>
          <p className="max-w-[650px] text-[17px] leading-relaxed text-ink-muted">
            {t("public:intro")}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-5">
            <button
              type="button"
              className={buttonClassName({ size: "lg" })}
              onClick={() => navigate("/login")}
            >
              {t("public:start")}
              <ArrowRight size={18} />
            </button>
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-brand-900">
              <Sparkles size={16} />
              {t("public:community")}
            </span>
          </div>
        </div>

        <div
          className="relative min-h-[470px]"
          aria-label={t("public:preview")}
        >
          <div className="absolute right-[3%] top-[3%] h-48 w-48 rounded-full bg-brand-100 blur-2xl" />
          <div className="absolute bottom-[2%] left-[2%] h-40 w-40 rounded-full bg-accent-100 blur-2xl" />
          <div className="absolute inset-[5%_0_0_5%] overflow-hidden rounded-[10px] border border-brand-800/15 bg-white shadow-[0_35px_90px_rgba(7,59,102,0.2)]">
            <div className="flex h-12 items-center gap-2 border-b border-line bg-brand-950 px-5 text-[9px] font-bold tracking-[0.12em] text-white/70">
              <span className="mr-auto">{t("public:room")}</span>
              <i className="h-2 w-2 rounded-full bg-accent-500" />
              <i className="h-2 w-2 rounded-full bg-brand-500" />
              <i className="h-2 w-2 rounded-full bg-emerald-400" />
            </div>
            <div className="grid grid-cols-[1fr_180px] gap-5 p-6 max-sm:grid-cols-1">
              <div className="grid gap-2">
                <small className="text-[9px] font-extrabold tracking-wider text-brand-700">
                  {t("public:next")}
                </small>
                <strong className="text-2xl text-ink">
                  {t("public:practice")}
                </strong>
                <span className="text-xs text-ink-subtle">
                  {t("public:sampleTime")}
                </span>
                <div className="mt-4 flex flex-wrap gap-2">
                  <b className="inline-flex items-center gap-1.5 rounded bg-brand-50 px-2 py-1.5 text-[10px] text-brand-900">
                    <Mic2 size={13} />
                    {t("public:speaking")}
                  </b>
                  <b className="inline-flex items-center gap-1.5 rounded bg-brand-50 px-2 py-1.5 text-[10px] text-brand-900">
                    <MessageCircle size={13} />
                    {t("public:mentorFeedback")}
                  </b>
                </div>
              </div>
              <div className="border-l border-line pl-5 max-sm:border-l-0 max-sm:border-t max-sm:pl-0 max-sm:pt-4">
                <small className="text-[9px] font-bold tracking-wider text-ink-subtle">
                  {t("public:momentum")}
                </small>
                <strong className="my-3 block text-4xl text-brand-900">
                  64%
                </strong>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <i className="block h-full w-[64%] bg-brand-600" />
                </div>
                <span className="mt-2 block text-[10px] text-emerald-700">
                  {t("public:sampleGrowth")}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-3 border-t border-line max-sm:grid-cols-1">
              {[
                [
                  BookOpenCheck,
                  t("public:sampleSessions", { count: 12 }),
                  t("public:completed"),
                ],
                [
                  CalendarDays,
                  t("public:sampleTasks", { count: 2 }),
                  t("public:thisWeek"),
                ],
                [
                  ChartNoAxesCombined,
                  `${formatNumber(8.5)} / 10`,
                  t("public:latestGrade"),
                ],
              ].map(([Icon, value, label]) => {
                const MetricIcon = Icon as typeof BookOpenCheck;
                return (
                  <span
                    className="grid min-h-24 place-content-center justify-items-center gap-1 border-r border-line last:border-r-0"
                    key={String(value)}
                  >
                    <MetricIcon size={18} className="text-brand-700" />
                    <b className="text-xs">{String(value)}</b>
                    <small className="text-[10px] text-ink-subtle">
                      {String(label)}
                    </small>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
