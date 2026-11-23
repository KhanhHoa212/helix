import { useState } from "react";
import { LogIn } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";
import BrandLogo from "@/components/common/BrandLogo";
import LanguageSelector from "@/components/common/LanguageSelector";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { buttonClassName } from "@/components/ui";
import { PhinBubble } from "@/pages/shared/welcome/PhinBubble";

const PHIN_LINES = ["greeting", "line1", "line2", "line3"] as const;

/** Big press-down button used for Phin's calls to action. */
export const chunkyPrimary =
  "inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl border-0 bg-accent-500 px-6 text-base font-extrabold text-white shadow-[0_5px_0_theme(colors.accent.700)] transition-[transform,box-shadow,background-color] hover:bg-accent-600 active:translate-y-[5px] active:shadow-none focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-accent-600";
export const chunkySecondary =
  "inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-b-[5px] border-brand-200 bg-white px-6 text-base font-extrabold text-brand-800 transition-[transform,border-width] hover:bg-brand-50 active:translate-y-[3px] active:border-b-2 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand-600";

/**
 * The welcome hero, where Phin greets visitors first. The login page reuses it
 * as a blurred, static backdrop (`decorative`).
 */
export default function WelcomeIntro({
  decorative = false,
}: {
  decorative?: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [line, setLine] = useState(0);
  const [hop, setHop] = useState(0);
  const Heading = decorative ? "h2" : "h1";

  const talk = () => {
    setLine((n) => (n + 1) % PHIN_LINES.length);
    setHop((n) => n + 1);
  };

  return (
    <>
      <header className="mx-auto flex min-h-[80px] w-[min(1280px,calc(100%-40px))] items-center gap-6 max-sm:w-[calc(100%-32px)]">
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
          className={buttonClassName({
            variant: "secondary",
            className: "whitespace-nowrap",
          })}
          onClick={() => navigate("/login")}
        >
          <LogIn size={17} aria-hidden="true" />
          {t("auth:signIn")}
        </button>
      </header>

      <section className="mx-auto grid min-h-[calc(100vh-80px)] w-[min(1280px,calc(100%-40px))] grid-cols-[1.05fr_0.95fr] items-center gap-[clamp(32px,6vw,96px)] pb-16 pt-6 max-lg:grid-cols-1 max-lg:pb-12 max-sm:w-[calc(100%-32px)]">
        <div className="relative mx-auto w-full max-w-[600px] max-lg:order-1">
          <div className="relative aspect-[6/5] w-full">
            <div
              aria-hidden="true"
              className="absolute inset-[8%_4%_4%_4%] rounded-[46%_54%_50%_50%/55%_48%_52%_45%] bg-[radial-gradient(circle_at_40%_35%,#e0f2fe_0%,#bae6fd_45%,#7dd3fc_100%)]"
            />
            <svg
              aria-hidden="true"
              viewBox="0 0 600 500"
              className="absolute inset-0 h-full w-full"
            >
              <path
                className="welcome-wave"
                d="M60 360C140 330 200 380 300 352C400 324 460 372 548 344"
                stroke="#fff"
                strokeOpacity=".75"
                strokeWidth="6"
                fill="none"
                strokeLinecap="round"
              />
              <path
                className="welcome-wave welcome-wave--slow"
                d="M90 404C170 380 230 420 320 398C410 376 470 414 520 396"
                stroke="#fff"
                strokeOpacity=".45"
                strokeWidth="4"
                fill="none"
                strokeLinecap="round"
              />
              <g fill="#fff" fillOpacity=".7">
                <circle
                  className="welcome-bubble-dot"
                  cx="120"
                  cy="250"
                  r="8"
                />
                <circle
                  className="welcome-bubble-dot"
                  style={{ animationDelay: "-1.2s" }}
                  cx="150"
                  cy="300"
                  r="5"
                />
                <circle
                  className="welcome-bubble-dot"
                  style={{ animationDelay: "-2.1s" }}
                  cx="470"
                  cy="280"
                  r="7"
                />
              </g>
            </svg>
            <div
              aria-hidden="true"
              className="welcome-ripple absolute bottom-[14%] left-1/2 h-[12%] w-[46%] -translate-x-1/2 rounded-[50%] border-2 border-white/80"
            />
            <button
              type="button"
              onClick={decorative ? undefined : talk}
              tabIndex={decorative ? -1 : 0}
              aria-label={t("public:phin.tap")}
              className="welcome-phin absolute bottom-[14%] left-1/2 w-[68%] -translate-x-1/2 border-0 bg-transparent p-0 focus-visible:rounded-3xl focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-4 focus-visible:outline-brand-600"
            >
              <span key={hop} className={hop ? "welcome-hop block" : "block"}>
                <DolphinMascot
                  size={420}
                  swim
                  mood={line === 0 ? "excited" : "happy"}
                  pop
                  className="h-auto w-full"
                />
              </span>
            </button>
            <div className="welcome-bubble absolute right-[-2%] top-[2%] z-10 w-[min(300px,58%)] max-sm:right-0">
              <PhinBubble
                text={t(`public:phin.${PHIN_LINES[line]}`)}
                typed={!decorative}
                tail="bottom"
              />
            </div>
          </div>
          {!decorative && (
            <p className="mt-1 text-center text-xs font-semibold text-ink-subtle">
              {t("public:phin.tapHint")}
            </p>
          )}
        </div>

        <div className="max-lg:order-2 max-lg:text-center">
          <Heading className="m-0 text-[clamp(40px,5.4vw,72px)] font-black leading-[0.98] tracking-[-0.045em] text-brand-950">
            {t("public:heroTitle")}
          </Heading>
          <p className="mx-0 mb-0 mt-6 max-w-[540px] text-[17px] leading-relaxed text-ink-muted max-lg:mx-auto">
            {t("public:heroIntro")}
          </p>
          <div className="mt-9 grid max-w-[380px] gap-3 max-lg:mx-auto">
            <button
              type="button"
              className={chunkyPrimary}
              tabIndex={decorative ? -1 : 0}
              onClick={() =>
                document
                  .getElementById("phin-start")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
            >
              {t("public:startWithPhin")}
            </button>
            <button
              type="button"
              className={chunkySecondary}
              tabIndex={decorative ? -1 : 0}
              onClick={() => navigate("/login")}
            >
              {t("public:haveAccount")}
            </button>
          </div>
          <p className="mt-5 text-xs font-semibold text-ink-subtle">
            {t("public:accountNote")}
          </p>
        </div>
      </section>
      <style>{WELCOME_CSS}</style>
    </>
  );
}

const WELCOME_CSS = `
@media (prefers-reduced-motion:no-preference){
  .welcome-phin{animation:welcome-arrive .9s cubic-bezier(.2,1.4,.4,1) both}
  .welcome-bubble{animation:welcome-pop .45s .75s cubic-bezier(.2,1.5,.4,1) both}
  .welcome-ripple{animation:welcome-ripple 3.2s ease-out infinite}
  .welcome-hop{animation:welcome-hop .9s cubic-bezier(.3,1.3,.5,1)}
  .welcome-wave{animation:welcome-wave 5s ease-in-out infinite alternate}
  .welcome-wave--slow{animation-duration:7s}
  .welcome-bubble-dot{animation:welcome-rise 4s ease-in infinite}
}
@keyframes welcome-arrive{0%{opacity:0;transform:translate(-50%,90px) rotate(-12deg) scale(.7)}60%{opacity:1}100%{transform:translate(-50%,0)}}
@keyframes welcome-pop{0%{opacity:0;transform:translateY(10px) scale(.85)}100%{opacity:1;transform:none}}
@keyframes welcome-ripple{0%{opacity:.8;transform:translateX(-50%) scale(.7)}100%{opacity:0;transform:translateX(-50%) scale(1.25)}}
@keyframes welcome-wave{from{transform:translateX(-12px)}to{transform:translateX(12px)}}
@keyframes welcome-rise{0%{transform:translateY(0);opacity:0}20%{opacity:.8}100%{transform:translateY(-90px);opacity:0}}
@keyframes welcome-hop{0%,100%{transform:none}35%{transform:translateY(-70px) rotate(-16deg)}65%{transform:translateY(-30px) rotate(12deg)}85%{transform:translateY(6px) rotate(2deg)}}
`;
