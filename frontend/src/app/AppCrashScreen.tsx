import { useEffect } from "react";
import { useRouteError } from "react-router-dom";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";

/**
 * What a page that failed to draw shows instead of the router's developer screen: what happened, and a reload. A deploy that
 * replaced the files an open page still asks for is a common cause, and reloading fixes it.
 */
export function AppCrashScreen() {
  const error = useRouteError();
  const { t } = useTranslation();

  useEffect(() => {
    console.error("The page could not be shown.", error);
  }, [error]);

  return (
    <main
      role="alert"
      className="grid min-h-screen place-content-center place-items-center gap-3 bg-canvas p-8 text-center text-ink"
    >
      <AlertTriangle size={30} className="text-rose-600" aria-hidden />
      <h1 className="text-xl font-bold">{t("common:crash.title")}</h1>
      <p className="m-0 max-w-xl text-ink-muted">{t("common:crash.body")}</p>
      <Button icon={RotateCcw} onClick={() => window.location.reload()}>
        {t("common:crash.reload")}
      </Button>
    </main>
  );
}
