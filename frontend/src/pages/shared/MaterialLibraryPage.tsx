import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import { BookOpen, Folder, Users } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { useAuth } from "@/features/auth/AuthContext";
import { MaterialLibraryBrowser } from "@/features/materials/components/MaterialLibraryBrowser";

export default function MaterialLibraryPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const coordinator = user?.role === "Coordinator";
  const [showShared, setShowShared] = useState(false);
  const shared = coordinator || showShared;
  return (
    <div
      className="mx-auto min-w-0 max-w-[1600px] space-y-5"
      data-material-library-page
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-brand-200 bg-brand-50 text-brand-700">
            <BookOpen className="size-5" aria-hidden />
          </span>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-ink">
              {t("materials:title")}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              {t("materials:libraryDescription")}
            </p>
          </div>
        </div>
        {!coordinator && (
          <div
            className="inline-flex max-w-full rounded-xl border border-line bg-surface/80 p-1"
            aria-label={t("materials:scope")}
          >
            {[false, true].map((value) => {
              const Icon = value ? Users : Folder;
              return (
                <button
                  key={String(value)}
                  type="button"
                  aria-pressed={shared === value}
                  onClick={() => setShowShared(value)}
                  className={cn(
                    "flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors sm:px-4",
                    shared === value
                      ? "bg-brand-50 text-brand-700"
                      : "text-ink-muted hover:bg-surface-muted",
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  {value ? t("materials:shared") : t("materials:personal")}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <MaterialLibraryBrowser
        key={`${user?.id}-${shared}`}
        ownerId={Number(user?.id)}
        shared={shared}
        canManage={coordinator || !shared}
      />
    </div>
  );
}
