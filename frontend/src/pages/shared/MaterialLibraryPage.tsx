import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import { Folder, Users } from "lucide-react";
import { WorkspacePageHeader } from "@/components/common/WorkspacePageHeader";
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
    <div className="min-w-0 space-y-5" data-material-library-page>
      <WorkspacePageHeader
        title={t("materials:title")}
        actions={
          !coordinator ? (
            <div
              className="inline-flex max-w-full rounded-xl border border-line bg-surface p-1"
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
                      "flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-3 text-xs font-semibold transition-colors sm:px-3.5",
                      shared === value
                        ? "bg-brand-50 text-brand-700"
                        : "text-ink-muted hover:bg-surface-muted hover:text-ink",
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden />
                    {value ? t("materials:shared") : t("materials:personal")}
                  </button>
                );
              })}
            </div>
          ) : undefined
        }
      />
      <MaterialLibraryBrowser
        key={`${user?.id}-${shared}`}
        ownerId={Number(user?.id)}
        shared={shared}
        canManage={coordinator || !shared}
      />
    </div>
  );
}
