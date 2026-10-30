import { Maximize, Minimize } from "lucide-react";
import { useFullscreen } from "@/shared/hooks/useFullscreen";
import { cn } from "@/shared/utils/cn";
import { toast } from "@/shared/utils/toast";
import { useTranslation } from "@/shared/i18n";

export function FullscreenToggle({ className }: { className?: string } = {}) {
  const { t } = useTranslation();
  const { isFullscreen, isSupported, isPending, toggle } = useFullscreen();

  if (!isSupported) return null;

  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await toggle();
        } catch {
          toast.error(t("fullscreen.unavailable"));
        }
      }}
      disabled={isPending}
      aria-busy={isPending}
      className={cn(
        "relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2",
        isFullscreen
          ? "bg-brand-50 text-brand-700 hover:bg-brand-100"
          : "text-slate-500 hover:bg-brand-100 hover:text-slate-900",
        className,
      )}
      aria-label={t(isFullscreen ? "fullscreen.exit" : "fullscreen.enter")}
      title={t(isFullscreen ? "fullscreen.exit" : "fullscreen.enter")}
    >
      {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
    </button>
  );
}

export default FullscreenToggle;
