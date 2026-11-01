import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Download, X } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useMonitoring } from "../context";
import type { MonitoringParams } from "../types";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { formatNumber } from "@/shared/i18n/formatting";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useAuth } from "@/features/auth/AuthContext";
import { Button } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
export function MonitoringReportButton({
  scope,
  view,
  disabled,
}: {
  scope: MonitoringParams;
  view: string;
  disabled: boolean;
}) {
  const { api, audience } = useMonitoring();
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const id = params.get("report");
  const [setup, setSetup] = useState(false);
  const [evidence, setEvidence] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [table, setTable] = useState<string>();
  const [page, setPage] = useState(1);
  const result = useApiResource(
    () => api.report(id!, table, page),
    [id, table, page],
    {
      queryKey: [audience, user?.id, "monitoring-report", id, table, page],
      enabled: Boolean(id),
    },
  );
  const limits = useApiResource((signal) => api.reportLimits({ signal }), [], {
    queryKey: [audience, user?.id, "monitoring-report-limits"],
    enabled: setup,
  });
  const data = result.data;
  const current =
    data?.tables.find((item) => item.key === table) ?? data?.tables[0];
  const vi = i18n.resolvedLanguage === "vi";
  const close = () => {
    setSetup(false);
    setError(null);
    const next = new URLSearchParams(params);
    next.delete("report");
    setParams(next, { replace: true });
  };
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const report = await api.createReport(
        scope,
        view,
        vi ? "vi" : "en",
        evidence,
      );
      const next = new URLSearchParams(params);
      next.set("report", report.id);
      setParams(next);
      setSetup(false);
      setTable(undefined);
      setPage(1);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const download = async (format: "xlsx" | "csv") => {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      const { url } = await api.downloadReport(id, format);
      const link = document.createElement("a");
      link.href = url;
      link.rel = "noopener";
      link.click();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const cell = (value: unknown, type: string) =>
    value == null
      ? "—"
      : type === "number"
        ? new Intl.NumberFormat(
            data?.language === "vi" ? "vi-VN" : "en-GB",
          ).format(Number(value))
        : type === "date"
          ? formatDate(String(value))
          : type === "datetime"
            ? formatDateTime(String(value))
            : String(value);
  return (
    <div className="flex justify-end">
      <Button
        size="sm"
        variant="secondary"
        icon={Download}
        disabled={disabled}
        onClick={() => setSetup(true)}
      >
        {t("monitoring:report.open")}
      </Button>
      <Dialog.Root
        open={setup || Boolean(id)}
        onOpenChange={(open) => {
          if (!open && !busy) close();
        }}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-[9998] bg-slate-900/40" />
          <Dialog.Popup className="fixed inset-3 z-[9999] flex min-h-0 flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-xl md:inset-x-[5%] md:inset-y-8">
            <header className="flex items-start justify-between gap-3 border-b border-line p-5">
              <div>
                <Dialog.Title className="text-xl font-bold text-brand-950">
                  {t(
                    id
                      ? "monitoring:report.snapshotTitle"
                      : "monitoring:report.title",
                  )}
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-sm text-ink-muted">
                  {t(
                    id
                      ? "monitoring:report.snapshotHelp"
                      : "monitoring:report.help",
                  )}
                </Dialog.Description>
              </div>
              <Dialog.Close
                disabled={busy}
                aria-label={t("common:actions.close")}
                className="rounded-lg p-2"
              >
                <X size={20} />
              </Dialog.Close>
            </header>
            <div className="min-h-0 flex-1 overflow-auto p-5">
              {(error || result.error) && (
                <div
                  role="alert"
                  className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800"
                >
                  {getErrorMessage(error ?? result.error)}
                </div>
              )}
              {!id ? (
                <div className="space-y-5">
                  <p className="text-sm">{t("monitoring:report.scopeHelp")}</p>
                  <dl className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-slate-50 p-4 text-sm sm:grid-cols-2">
                    <div>
                      {t("monitoring:report.view")}:{" "}
                      {t(
                        `monitoring:tab${view === "operations" ? "Operations" : view === "learning" ? "Learning" : "Students"}`,
                      )}
                    </div>
                    <div>
                      {t("monitoring:report.language")}:{" "}
                      {t(vi ? "common:language.vi" : "common:language.en")}
                    </div>
                    <div>
                      {t("monitoring:report.scope")}:{" "}
                      <ReportScopeNames scope={scope} />
                    </div>
                    <div>
                      {t("monitoring:periodAria")}:{" "}
                      {view === "operations"
                        ? t("monitoring:currentScope")
                        : scope.fromDate
                          ? `${formatDate(scope.fromDate)} – ${formatDate(scope.toDate!)}`
                          : t(
                              scope.weeks === 4
                                ? "monitoring:last4"
                                : "monitoring:last8",
                            )}
                    </div>
                    <div>
                      {t("monitoring:report.filters")}:{" "}
                      {[
                        scope.search,
                        scope.problem && scope.problem !== "All"
                          ? t(
                              `monitoring:problems.${scope.problem as "Absent" | "Unrecorded" | "MissingWork" | "NoEvidence" | "MissingMentor" | "MissingPeriod" | "NoSessions" | "Full"}`,
                            )
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || t("monitoring:allProblems")}
                    </div>
                  </dl>
                  {view !== "operations" && (
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={evidence}
                        onChange={(e) => setEvidence(e.target.checked)}
                        className="mt-1"
                      />
                      {t("monitoring:report.evidence")}
                    </label>
                  )}
                  <p className="text-xs text-ink-muted">
                    {limits.data
                      ? t("monitoring:report.limits", {
                          rows: formatNumber(limits.data.maxRows),
                          evidence: formatNumber(limits.data.maxEvidence),
                          size: formatNumber(
                            limits.data.maxFileSizeBytes / 1048576,
                          ),
                          hours: formatNumber(limits.data.retentionHours),
                        })
                      : t(
                          limits.error
                            ? "monitoring:report.limitsUnavailable"
                            : "monitoring:optionsLoading",
                        )}
                    {limits.error && (
                      <button
                        onClick={limits.reload}
                        className="ml-2 underline"
                      >
                        {t("monitoring:retry")}
                      </button>
                    )}
                  </p>
                  <Button
                    disabled={
                      busy ||
                      limits.loading ||
                      Boolean(limits.error) ||
                      !limits.data
                    }
                    onClick={() => void create()}
                  >
                    {t(
                      busy
                        ? "monitoring:report.creating"
                        : "monitoring:report.create",
                    )}
                  </Button>
                </div>
              ) : !data ? (
                <p role="status">{t("monitoring:optionsLoading")}</p>
              ) : (
                <div className="space-y-4">
                  <p className="rounded-lg bg-brand-50 p-3 text-sm">
                    {t("monitoring:report.captured", {
                      time: formatDateTime(data.context.evaluatedAtUtc),
                      expires: formatDateTime(data.expiresAt),
                    })}
                  </p>
                  <p className="text-xs font-semibold text-ink-muted">
                    {t("monitoring:report.fileLanguage")}:{" "}
                    {t(
                      data.language === "vi"
                        ? "common:language.vi"
                        : "common:language.en",
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      aria-label={t("monitoring:report.section")}
                      className="max-w-full rounded-lg border border-line p-2 text-sm"
                      value={current?.key}
                      onChange={(e) => {
                        setTable(e.target.value);
                        setPage(1);
                      }}
                    >
                      {data.tables.map((item) => (
                        <option key={item.key} value={item.key}>
                          {data.language === "vi" ? item.vi : item.en} (
                          {formatNumber(item.totalCount)})
                        </option>
                      ))}
                    </select>
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => void download("xlsx")}
                    >
                      XLSX
                    </Button>
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => void download("csv")}
                    >
                      CSV (.zip)
                    </Button>
                  </div>
                  {current?.totalCount === 0 ? (
                    <p className="rounded-lg border border-line p-6 text-sm">
                      {t("monitoring:report.empty")}
                    </p>
                  ) : (
                    current && (
                      <>
                        <div className="overflow-x-auto rounded-lg border border-line">
                          <table className="min-w-full text-left text-xs">
                            <thead className="bg-slate-50">
                              <tr>
                                {current.columns.map((col) => (
                                  <th
                                    key={col.key}
                                    className="whitespace-nowrap border-b border-line px-3 py-3"
                                  >
                                    {data.language === "vi" ? col.vi : col.en}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {current.rows.map((row, index) => (
                                <tr
                                  key={index}
                                  className="border-b border-line"
                                >
                                  {row.map((v, i) => (
                                    <td
                                      key={i}
                                      className="min-w-28 max-w-96 whitespace-pre-wrap break-words px-3 py-3"
                                    >
                                      {cell(v, current.columns[i].type)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <Pagination
                          page={page}
                          pageSize={20}
                          totalCount={current.totalCount}
                          totalPages={Math.ceil(current.totalCount / 20)}
                          onChange={setPage}
                        />
                      </>
                    )
                  )}
                </div>
              )}
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

function ReportScopeName({
  kind,
  id,
  scope,
}: {
  kind: "program" | "course" | "class";
  id: number;
  scope: MonitoringParams;
}) {
  const { api, audience } = useMonitoring();
  const { user } = useAuth();
  const { t } = useTranslation();
  const result = useApiResource(
    (signal) =>
      api.options(
        {
          ...scope,
          search: undefined,
          kind,
          selectedId: id,
          pageNumber: 1,
          pageSize: 1,
        },
        { signal },
      ),
    [kind, id, scope],
    {
      queryKey: [
        audience,
        user?.id,
        "report-scope-name",
        kind,
        id,
        scope.programId,
        scope.courseId,
      ],
    },
  );
  return (
    <span>
      {result.data?.items.find((item) => item.id === id)?.name ??
        t(
          result.loading
            ? "monitoring:selectionLoading"
            : "monitoring:selectionUnavailable",
        )}
    </span>
  );
}
function ReportScopeNames({ scope }: { scope: MonitoringParams }) {
  const { t } = useTranslation();
  const items = (
    [
      ["program", scope.programId],
      ["course", scope.courseId],
      ["class", scope.classId],
    ] as const
  ).filter((entry): entry is ["program" | "course" | "class", number] =>
    Boolean(entry[1]),
  );
  return items.length
    ? items.map(([kind, id], index) => (
        <span key={kind}>
          {index > 0 ? " · " : ""}
          <ReportScopeName kind={kind} id={id} scope={scope} />
        </span>
      ))
    : t("monitoring:allProgram");
}
