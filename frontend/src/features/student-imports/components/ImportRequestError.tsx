import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { InlineNotice } from "@/components/ui";
import { normalizeApiError } from "@/shared/api/apiError";

export default function ImportRequestError({ error }: { error: unknown }) {
  useTranslation();
  const normalized = normalizeApiError(error);
  const title = getErrorMessage(normalized);
  const details = [
    ...new Set(
      normalized.validationIssues.length
        ? normalized.validationIssues.map((issue) =>
            getErrorMessage({
              message: issue.message,
              validationIssues: [issue],
            }),
          )
        : Object.values(normalized.fieldErrors).flat(),
    ),
  ].filter((detail) => detail !== title);
  return (
    <InlineNotice tone="danger" title={title}>
      {details.length > 0 ? details.join(" · ") : null}
    </InlineNotice>
  );
}
