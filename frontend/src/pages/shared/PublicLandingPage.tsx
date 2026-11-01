import { useTranslation } from "@/shared/i18n";
import {
  BookOpenCheck,
  CheckCircle2,
  Headphones,
  HeartHandshake,
} from "lucide-react";
import WelcomeIntro from "@/components/common/WelcomeIntro";

const featureClass =
  "grid min-h-[190px] content-start gap-3 border border-line bg-white p-6 shadow-sm";

export default function PublicLandingPage() {
  const { t } = useTranslation();
  return (
    <main className="app-canvas min-h-screen overflow-hidden text-ink">
      <WelcomeIntro />

      <section className="mx-auto flex w-[min(1480px,calc(100%-40px))] items-end justify-between gap-8 border-y border-brand-900/10 py-10 max-md:block max-sm:w-[calc(100%-32px)]">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-brand-700">
            {t("public:betterPractice")}
          </span>
          <h2 className="mb-0 mt-3 text-[clamp(30px,4vw,50px)] text-brand-950">
            {t("public:keepMoving")}
          </h2>
        </div>
        <p className="mb-0 max-w-[520px] text-sm text-ink-muted max-md:mt-4">
          {t("public:journey")}
        </p>
      </section>

      <section className="mx-auto grid w-[min(1480px,calc(100%-40px))] grid-cols-4 gap-3 py-10 max-lg:grid-cols-2 max-sm:w-[calc(100%-32px)] max-sm:grid-cols-1">
        <div className={featureClass}>
          <BookOpenCheck size={22} className="text-brand-700" />
          <strong>{t("public:purpose")}</strong>
          <span className="text-sm text-ink-muted">
            {t("public:fourSkills")}
          </span>
        </div>
        <div className={featureClass}>
          <HeartHandshake size={22} className="text-brand-700" />
          <strong>{t("public:support")}</strong>
          <span className="text-sm text-ink-muted">
            {t("public:supportDescription")}
          </span>
        </div>
        <div className={featureClass}>
          <CheckCircle2 size={22} className="text-brand-700" />
          <strong>{t("public:wins")}</strong>
          <span className="text-sm text-ink-muted">
            {t("public:winsDescription")}
          </span>
        </div>
        <div className={featureClass}>
          <Headphones size={22} className="text-brand-700" />
          <strong>{t("public:ownRhythm")}</strong>
          <span className="text-sm text-ink-muted">
            {t("public:ownRhythmDescription")}
          </span>
        </div>
      </section>

      <footer className="mx-auto flex min-h-20 w-[min(1480px,calc(100%-40px))] items-center justify-between border-t border-brand-900/10 text-[10px] text-ink-subtle max-sm:w-[calc(100%-32px)]">
        <span>© 2026 Hope School · HELIX</span>
        <span>{t("public:intent")}</span>
      </footer>
    </main>
  );
}
