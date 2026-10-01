import { InlineNotice } from "@/components/ui";
import { normalizeApiError } from "@/shared/api/apiError";

export default function ImportRequestError({ error }: { error: unknown }) {
  const normalized = normalizeApiError(error);
  const details = [...new Set(Object.values(normalized.fieldErrors).flat())];
  return (
    <InlineNotice tone="danger" title={normalized.message}>
      {details.length > 1 ? details.join(" · ") : null}
    </InlineNotice>
  );
}
