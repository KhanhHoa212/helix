import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { normalizeApiError } from "@/shared/api/apiError";
import { AlertCircle } from "lucide-react";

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
    <div
      className="flex items-start gap-2.5 rounded-xl border border-rose-200/90 bg-rose-50/80 p-3.5 text-xs text-rose-800 transition-all duration-200 shadow-xs"
      role="alert"
    >
      <AlertCircle size={16} className="mt-0.5 shrink-0 text-rose-600 -translate-y-px" aria-hidden="true" />
      <div className="flex-1 space-y-0.5">
        <h4 className="text-xs font-bold text-rose-950 leading-snug">{title}</h4>
        {details.length > 0 && (
          <p className="mb-0 text-rose-800/90 leading-relaxed font-normal">
            {details.join(" · ")}
          </p>
        )}
      </div>
    </div>
  );
}
