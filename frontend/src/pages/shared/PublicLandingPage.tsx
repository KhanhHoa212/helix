import { useNavigate } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import WelcomeIntro, { chunkyPrimary } from "@/components/common/WelcomeIntro";
import PhinJourney from "./welcome/PhinJourney";
import PhinOnboarding from "./welcome/PhinOnboarding";

export default function PublicLandingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <main className="app-canvas min-h-screen overflow-hidden text-ink">
      <WelcomeIntro />
      <PhinOnboarding />
      <PhinJourney />

      <section className="mx-auto mb-16 w-[min(1080px,calc(100%-32px))]">
        <div className="relative grid grid-cols-[auto_1fr] items-center gap-8 overflow-hidden rounded-[32px] bg-brand-900 px-10 py-12 text-white max-md:grid-cols-1 max-md:px-6 max-md:text-center">
          <div
            aria-hidden="true"
            className="absolute -right-20 -top-24 size-72 rounded-full border-[28px] border-white/5"
          />
          <DolphinMascot
            size={200}
            swim
            pop
            mood="excited"
            className="mx-auto"
          />
          <div className="relative">
            <h2 className="m-0 text-[clamp(28px,3.4vw,44px)] font-black tracking-[-0.03em]">
              {t("public:finalTitle")}
            </h2>
            <p className="mb-0 mt-3 max-w-[520px] text-white/80 max-md:mx-auto">
              {t("public:finalBody")}
            </p>
            <div className="mt-7 max-w-[320px] max-md:mx-auto">
              <button
                type="button"
                className={chunkyPrimary}
                onClick={() => navigate("/login")}
              >
                {t("public:finalCta")}
              </button>
            </div>
          </div>
        </div>
      </section>

      <footer className="mx-auto flex min-h-20 w-[min(1280px,calc(100%-40px))] items-center justify-between gap-4 border-t border-brand-900/10 text-xs text-ink-subtle max-sm:w-[calc(100%-32px)] max-sm:flex-col max-sm:justify-center max-sm:py-6">
        <span>© 2026 Hope School · HELIX</span>
        <span>{t("public:footerNote")}</span>
      </footer>
    </main>
  );
}
