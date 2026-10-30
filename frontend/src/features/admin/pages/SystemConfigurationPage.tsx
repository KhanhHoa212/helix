import { PageHeader } from "@/components/ui";
import { UnavailableState } from "@/components/common/AsyncStates";
import { useTranslation } from "@/shared/i18n";

export default function SystemConfigurationPage() {
  const { t } = useTranslation("admin");

  return (
    <>
      <PageHeader
        eyebrow={t("systemConfig.eyebrow")}
        title={t("systemConfig.title")}
        description={t("systemConfig.description")}
      />
      <UnavailableState
        title={t("systemConfig.unavailableTitle")}
        description={t("systemConfig.unavailableDesc")}
      />
    </>
  );
}
