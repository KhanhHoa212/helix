import { useTranslation } from "@/shared/i18n";
import { PageHeader } from "@/components/ui";
import { UnavailableState } from "@/components/common/AsyncStates";
export default function ProfileSettingsPage() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader
        eyebrow={t("notifications:account")}
        title={t("notifications:profileTitle")}
      />
      <UnavailableState
        title={t("notifications:profileUnavailable")}
        description={t("notifications:profileHelp")}
      />
    </>
  );
}
