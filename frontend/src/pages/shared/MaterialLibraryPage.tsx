import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import { Button } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthContext";
import { MaterialLibraryBrowser } from "@/features/materials/components/MaterialLibraryBrowser";

export default function MaterialLibraryPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const coordinator = user?.role === "Coordinator";
  const [showShared, setShowShared] = useState(false);
  const shared = coordinator || showShared;
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-ink">{t("materials:title")}</h1>
      {!coordinator && (
        <div className="flex flex-wrap gap-2" aria-label={t("materials:scope")}>
          <Button
            variant={!shared ? "secondary" : "ghost"}
            aria-pressed={!shared}
            onClick={() => setShowShared(false)}
          >
            {t("materials:personal")}
          </Button>
          <Button
            variant={shared ? "secondary" : "ghost"}
            aria-pressed={shared}
            onClick={() => setShowShared(true)}
          >
            {t("materials:shared")}
          </Button>
        </div>
      )}
      <MaterialLibraryBrowser
        key={`${user?.id}-${shared}`}
        ownerId={Number(user?.id)}
        shared={shared}
        canManage={coordinator || !shared}
      />
    </div>
  );
}
