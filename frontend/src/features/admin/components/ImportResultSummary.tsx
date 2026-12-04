import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Mail,
  RotateCcw,
  School,
  UserCheck,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import type { BulkImportResult } from "../types";

interface ImportResultSummaryProps {
  result: BulkImportResult;
  onReset: () => void;
  onNavigateToUsers: () => void;
  onNavigateToClass?: () => void;
}

export function ImportResultSummary({
  result,
  onReset,
  onNavigateToUsers,
  onNavigateToClass,
}: ImportResultSummaryProps) {
  const { t } = useTranslation("admin");
  const { createdCount, createdUsers } = result;
  const enrolledExistingCount = result.enrolledExistingCount ?? 0;
  const skippedCount = result.skippedCount ?? 0;
  const importedCount = createdCount + enrolledExistingCount;
  const hasClass = Boolean(result.classId && result.className);

  return (
    <div className="space-y-6">
      {/* Success Card */}
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-8 text-center shadow-sm">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 shadow-sm">
          <CheckCircle2 size={36} />
        </div>

        <h3 className="mt-4 text-xl font-extrabold text-ink">
          {t("bulkImport.summarySuccessTitle", { count: importedCount })}
        </h3>
        <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">
          {t("bulkImport.summarySuccessDesc")}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-ink-muted">
          <div className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 shadow-xs border border-emerald-100">
            <Users size={16} className="text-emerald-600" />
            <span>
              {t("bulkImport.summaryCreatedCount", { count: createdCount })}
            </span>
          </div>
          {enrolledExistingCount > 0 && (
            <div className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 shadow-xs border border-emerald-100">
              <UserCheck size={16} className="text-emerald-600" />
              <span>
                {t("bulkImport.summaryEnrolledExistingCount", {
                  count: enrolledExistingCount,
                })}
              </span>
            </div>
          )}
          {skippedCount > 0 && (
            <div className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 shadow-xs border border-amber-200">
              <AlertTriangle size={16} className="text-amber-600" />
              <span>
                {t("bulkImport.summarySkippedCount", { count: skippedCount })}
              </span>
            </div>
          )}
          <div className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 shadow-xs border border-emerald-100">
            <Mail size={16} className="text-emerald-600" />
            <span>{t("bulkImport.summaryEmailValid")}</span>
          </div>
        </div>
      </div>

      {/* Class Assignment Summary */}
      {hasClass && (
        <div className="flex flex-col gap-4 rounded-xl border border-brand-200 bg-brand-50/50 p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-700 shadow-xs">
              <School size={20} aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-brand-700">
                {t("bulkImport.summaryClassTitle")}
              </h4>
              <p className="text-base font-extrabold text-ink">
                {result.className}
              </p>
              <p className="text-xs font-semibold text-ink-muted">
                {t("bulkImport.summaryClassEnrolled", {
                  enrolled: result.enrolledCount ?? importedCount,
                  capacity: result.classCapacity ?? 0,
                })}
              </p>
            </div>
          </div>

          {onNavigateToClass && (
            <Button
              variant="primary"
              icon={ArrowRight}
              onClick={onNavigateToClass}
              className="shrink-0"
            >
              {t("bulkImport.summaryGoToClass")}
            </Button>
          )}
        </div>
      )}

      {/* Created Users List */}
      {createdUsers && createdUsers.length > 0 && (
        <div className="rounded-xl border border-line bg-surface shadow-sm overflow-hidden">
          <div className="border-b border-line bg-slate-50/50 p-4">
            <h4 className="text-sm font-bold text-ink">
              {t("bulkImport.summaryTableTitle", {
                count: createdUsers.length,
              })}
            </h4>
          </div>

          <div className="max-h-[320px] overflow-y-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-slate-100 text-ink-muted uppercase tracking-wider font-semibold border-b border-line">
                <tr>
                  <th className="px-4 py-2.5 w-16">
                    {t("bulkImport.summaryColId")}
                  </th>
                  <th className="px-4 py-2.5">
                    {t("bulkImport.summaryColName")}
                  </th>
                  <th className="px-4 py-2.5">
                    {t("bulkImport.summaryColEmail")}
                  </th>
                  <th className="px-4 py-2.5 w-32 text-center">
                    {t("bulkImport.summaryColRole")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {createdUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 font-mono text-ink-muted">
                      #{user.id}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-ink">
                      {user.fullName}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-ink">
                      {user.email}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <span className="inline-block rounded bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                        {t("bulkImport.summaryRoleStudent")}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="secondary" icon={RotateCcw} onClick={onReset}>
          {t("bulkImport.summaryImportAnother")}
        </Button>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button
            variant={hasClass ? "secondary" : "primary"}
            icon={Users}
            onClick={onNavigateToUsers}
            className="min-w-[220px]"
          >
            {t("bulkImport.summaryGoToUsers")}
          </Button>
          {hasClass && onNavigateToClass && (
            <Button
              variant="primary"
              icon={ArrowRight}
              onClick={onNavigateToClass}
              className="min-w-[220px]"
            >
              {t("bulkImport.summaryGoToClass")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
