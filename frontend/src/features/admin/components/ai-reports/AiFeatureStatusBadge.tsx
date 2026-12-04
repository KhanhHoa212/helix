import { Badge } from "@/components/ui";
import type { AiFeatureStatus } from "@/features/admin/types/aiReports";
import { useTranslation } from "@/shared/i18n";
import type { LooseT } from "./reportShared";

const TONES = {
  Healthy: "success",
  Attention: "warning",
  Idle: "neutral",
  NotConfigured: "info",
} as const;

export default function AiFeatureStatusBadge({
  status,
}: {
  status: AiFeatureStatus;
}) {
  const { t } = useTranslation("admin");
  const tr = t as unknown as LooseT;
  return <Badge tone={TONES[status]}>{tr(`aiReports.status.${status}`)}</Badge>;
}
