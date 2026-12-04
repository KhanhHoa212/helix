import { ChevronLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/ui";
import { AcademicAssistantReport } from "@/features/admin/components/ai-reports/AcademicAssistantReport";
import type { LooseT } from "@/features/admin/components/ai-reports/reportShared";
import { AI_REPORTS_PATH } from "@/features/admin/utils/aiFeatures";
import { useTranslation } from "@/shared/i18n";

/** Detailed report of the academic assistant, hosted in the AI reports area next to every other AI feature. */
export default function AdminAcademicAssistantReportPage() {
  const { t } = useTranslation("admin");
  const tr = t as unknown as LooseT;
  return (
    <>
      <Link
        to={AI_REPORTS_PATH}
        className="mb-3 inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-brand-700"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        {t("aiReports.backToOverview")}
      </Link>
      <PageHeader
        eyebrow={t("aiReports.eyebrow")}
        title={tr("aiReports.features.AcademicAssistant.name")}
        description={tr("aiReports.features.AcademicAssistant.description")}
      />
      <AcademicAssistantReport />
    </>
  );
}
