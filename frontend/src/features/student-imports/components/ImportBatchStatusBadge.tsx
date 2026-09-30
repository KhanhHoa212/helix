import { Badge } from "@/components/ui";
import type { ImportBatchStatus } from "@/features/student-imports/types";

export default function ImportBatchStatusBadge({
  status,
}: {
  status: ImportBatchStatus;
}) {
  return (
    <Badge
      tone={
        status === "Approved"
          ? "success"
          : status === "Rejected"
            ? "danger"
            : status === "Cancelled"
              ? "neutral"
              : "warning"
      }
    >
      {status}
    </Badge>
  );
}
