import { useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Home, RotateCcw } from "lucide-react";
import BrandLogo from "@/components/common/BrandLogo";
import LanguageSelector from "@/components/common/LanguageSelector";
import {
  DolphinMascot,
  type PhinMood,
} from "@/components/common/DolphinMascot";
import { Button, buttonClassName } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";

export type SystemErrorKind = "crash" | "updated" | "notFound" | "forbidden";

export interface SystemErrorPageProps {
  kind: SystemErrorKind;
  homeHref: string;
  /** Full page load of homeHref instead of a router link (used outside the app providers). */
  homeReload?: boolean;
  onReload?: () => void;
  reloading?: boolean;
}

const MOOD: Record<SystemErrorKind, PhinMood> = {
  crash: "worried",
  updated: "worried",
  notFound: "sleepy",
  forbidden: "sleepy",
};

// No history-length event exists; the value is read on the client only.
const subscribeNever = () => () => {};

export default function SystemErrorPage({
  kind,
  homeHref,
  homeReload = false,
  onReload,
  reloading = false,
}: SystemErrorPageProps) {
  const { t } = useTranslation();
  const canGoBack = useSyncExternalStore(
    subscribeNever,
    () => window.history.length > 1,
    () => false,
  );

  const showBack = kind === "notFound" && canGoBack;

  return (
    <div className="system-error-sky relative flex min-h-dvh flex-col overflow-x-hidden">
      <header
        className="relative z-10 flex items-center justify-between gap-3 px-4 pb-4 sm:px-8"
        style={{ paddingTop: "calc(1rem + var(--server-banner-h, 0px))" }}
      >
        <BrandLogo compact />
        <LanguageSelector />
      </header>

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pb-24 pt-2">
        <div className="-mb-6 flex justify-center" aria-hidden="true">
          <DolphinMascot size={140} swim pop mood={MOOD[kind]} />
        </div>
        <section className="w-full max-w-[480px] rounded-2xl bg-surface px-6 pb-8 pt-10 text-center shadow-xl ring-1 ring-line sm:px-8">
          <h1 className="m-0 text-2xl font-bold text-ink">
            {t(`systemError.${kind}.title`)}
          </h1>
          <p className="mx-auto mb-0 mt-3 max-w-sm text-sm text-ink-muted">
            {t(`systemError.${kind}.description`)}
          </p>

          {reloading ? (
            <p
              className="m-0 mt-6 text-sm font-semibold text-ink-muted"
              role="status"
            >
              {t("systemError.reloading")}
            </p>
          ) : (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {onReload ? (
                <Button icon={RotateCcw} onClick={onReload}>
                  {t("systemError.actions.reload")}
                </Button>
              ) : null}
              {showBack ? (
                <Button
                  variant="outline"
                  icon={ArrowLeft}
                  onClick={() => window.history.back()}
                >
                  {t("systemError.actions.back")}
                </Button>
              ) : null}
              {homeReload ? (
                <Button
                  variant={onReload || showBack ? "outline" : "primary"}
                  icon={Home}
                  onClick={() => window.location.assign(homeHref)}
                >
                  {t("systemError.actions.home")}
                </Button>
              ) : (
                <Link
                  to={homeHref}
                  className={buttonClassName({
                    variant: onReload || showBack ? "outline" : "primary",
                  })}
                >
                  <Home size={17} aria-hidden="true" />
                  {t("systemError.actions.home")}
                </Link>
              )}
            </div>
          )}
        </section>
      </main>

      <svg
        className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 w-full"
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0 160 C240 80 480 240 720 160 C960 80 1200 240 1440 160 L1440 320 L0 320 Z"
          fill="var(--sys-wave)"
          fillOpacity="0.35"
        />
        <path
          d="M0 220 C240 140 480 300 720 220 C960 140 1200 300 1440 220 L1440 320 L0 320 Z"
          fill="var(--sys-wave)"
          fillOpacity="0.55"
        />
      </svg>
    </div>
  );
}
