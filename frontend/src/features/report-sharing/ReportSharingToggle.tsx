import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Share2 } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { normalizeApiError } from "@/shared/api/apiError";
import { toast } from "@/shared/utils/toast";
import { reportSharingApi } from "./reportSharingApi";

/**
 * Coordinator/Admin switch shown inside the coordinator's program panel: decides whether
 * this program's attendance and assignment report is visible to Hope School. Self-contained
 * (own query and mutation) so the host panel only needs to render it.
 */
export default function ReportSharingToggle({
  programId,
  programStatus,
}: {
  programId: number;
  programStatus: string;
}) {
  useTranslation("hopeRep");
  const client = useQueryClient();
  const key = ["hope-school", "report-sharing", programId];
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => reportSharingApi.get(programId, signal),
  });
  const mutation = useMutation({
    mutationFn: (shared: boolean) => reportSharingApi.set(programId, shared),
    onSuccess: (result) => {
      client.setQueryData(key, result);
      void client.invalidateQueries({ queryKey: ["hope-school"] });
      toast.success(
        tr(
          result.shared ? "hopeRep:sharingOnToast" : "hopeRep:sharingOffToast",
        ),
      );
    },
    onError: (cause) => toast.error(getErrorMessage(normalizeApiError(cause))),
  });

  const shared = query.data?.shared ?? false;
  // Hope School only ever sees Active or Completed programs.
  const visibleStatus =
    programStatus === "Active" || programStatus === "Completed";

  return (
    <div className="border-t border-slate-100 pt-3 text-xs">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="flex items-center gap-1.5 font-semibold text-slate-500">
            <Share2 size={13} />
            {tr("hopeRep:sharingTitle")}
          </h4>
          <p className="mt-1 leading-relaxed text-slate-500">
            {visibleStatus
              ? tr("hopeRep:sharingHelp")
              : tr("hopeRep:sharingHiddenStatusHelp")}
          </p>
        </div>
        <label className="inline-flex shrink-0 cursor-pointer items-center gap-2">
          <span className="font-semibold text-slate-600">
            {shared ? tr("hopeRep:sharingOn") : tr("hopeRep:sharingOff")}
          </span>
          <input
            type="checkbox"
            role="switch"
            className="h-4 w-4 cursor-pointer accent-brand-700"
            checked={shared}
            disabled={query.isPending || query.isError || mutation.isPending}
            aria-label={tr("hopeRep:sharingTitle")}
            onChange={(event) => mutation.mutate(event.target.checked)}
          />
        </label>
      </div>
      {/* Say why the switch is unavailable instead of leaving a silent disabled box. */}
      {query.isError && (
        <p
          role="alert"
          className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 px-2.5 py-1.5 text-amber-900"
        >
          <span>{getErrorMessage(normalizeApiError(query.error))}</span>
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => void query.refetch()}
          >
            {tr("hopeRep:lookupRetry")}
          </button>
        </p>
      )}
    </div>
  );
}
