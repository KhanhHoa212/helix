import { useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { Button } from "@/components/ui";
import {
  DolphinLoader,
  DolphinMascot,
} from "@/components/common/DolphinMascot";
import { ErrorState } from "@/components/common/AsyncStates";
import { PhinBubble } from "@/components/common/PhinBubble";
import { useTranslation } from "@/shared/i18n";
import { PondAdoptionForm } from "./PondAdoptionForm";
import { POND_ART_CSS } from "./PondArt";
import type { PondController } from "./usePond";

export default function StudentPondOnboarding({
  pond,
  name,
}: {
  pond: PondController;
  name: string;
}) {
  const { logout } = useAuth();
  const { t } = useTranslation("pond");
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const firstName = name.trim().split(/\s+/).at(-1) || name;
  return (
    <main
      data-pond-onboarding
      className="min-h-dvh bg-[var(--blue-50)] px-4 py-5 text-ink sm:px-6 sm:py-8"
    >
      <style>{POND_ART_CSS}</style>
      <div className="mx-auto max-w-5xl">
        <header className="mb-6 flex items-center justify-between gap-4">
          <span className="text-lg font-bold tracking-wide text-[var(--blue-800)]">
            HELIX
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="bg-rose-500/10 text-rose-700 hover:bg-rose-500/15"
            disabled={busy || leaving}
            onClick={async () => {
              setLeaving(true);
              try {
                await logout();
              } catch {
                // AuthProvider clears the local session even when the network is offline.
              } finally {
                setLeaving(false);
              }
            }}
          >
            {t("onboarding.signOut")}
          </Button>
        </header>
        {pond.mode === "loading" ? (
          <div className="grid min-h-[65dvh] place-items-center">
            <DolphinLoader label={t("loading")} />
          </div>
        ) : pond.mode === "error" ? (
          <ErrorState onRetry={pond.retry} />
        ) : (
          <>
            <div
              className="mb-5 flex items-center gap-3 text-sm font-medium text-[var(--blue-800)]"
              aria-label={t("onboarding.progress", { step: choosing ? 2 : 1 })}
            >
              <span>
                {t("onboarding.progress", { step: choosing ? 2 : 1 })}
              </span>
              <span className="flex gap-1.5" aria-hidden="true">
                <span className="h-1.5 w-10 rounded-full bg-[var(--blue-600)]" />
                <span
                  className={`h-1.5 w-10 rounded-full ${choosing ? "bg-[var(--blue-600)]" : "bg-[var(--blue-200)]"}`}
                />
              </span>
            </div>
            <section
              className="mb-5 flex items-center gap-4 sm:gap-6"
              aria-label={t("onboarding.label")}
            >
              <DolphinMascot
                size={choosing ? 108 : 150}
                mood="excited"
                swim
                className="h-auto w-20 shrink-0 sm:w-32"
              />
              <PhinBubble
                key={String(choosing)}
                text={t(
                  choosing ? "onboarding.chooseLine" : "onboarding.hello",
                  { name: firstName },
                )}
                className="min-w-0 flex-1 sm:text-lg"
              />
            </section>
            {choosing ? (
              <>
                <PondAdoptionForm pond={pond} onBusy={setBusy} />
                <Button
                  variant="ghost"
                  icon={ArrowLeft}
                  className="mt-3"
                  disabled={busy}
                  onClick={() => setChoosing(false)}
                >
                  {t("onboarding.back")}
                </Button>
              </>
            ) : (
              <section className="rounded-3xl border border-[var(--blue-100)] bg-white p-6 sm:p-8">
                <h1 className="text-xl font-bold sm:text-2xl">
                  {t("onboarding.title")}
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-ink-muted">
                  {t("onboarding.body")}
                </p>
                <Button
                  className="mt-6"
                  icon={ArrowRight}
                  onClick={() => setChoosing(true)}
                >
                  {t("onboarding.start")}
                </Button>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
