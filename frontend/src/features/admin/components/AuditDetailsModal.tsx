import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Layers,
  Shield,
  User,
} from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { AuditActionBadge } from "./AuditActionBadge";
import { AuditFormattedDetails } from "./AuditFormattedDetails";
import type { AuditLog } from "@/features/admin/types";
import {
  formatAuditEntity,
  formatAuditIp,
} from "@/features/admin/utils/auditDisplay";
import { formatDateTime } from "@/shared/utils/date";
import { useOpenAuditTarget } from "@/features/admin/hooks/useOpenAuditTarget";

interface AuditDetailsModalProps {
  log: AuditLog | null;
  open: boolean;
  onClose: () => void;
}

export function AuditDetailsModal({
  log,
  open,
  onClose,
}: AuditDetailsModalProps) {
  const { t } = useTranslation("admin");
  const navigate = useNavigate();
  const [copiedIp, setCopiedIp] = useState(false);
  const auditTarget = useOpenAuditTarget();

  if (!log) return null;

  const canOpen = auditTarget.canOpen(log);
  const opening = auditTarget.openingId === log.id;
  const openError = auditTarget.error;
  const openTarget = () => auditTarget.open(log, onClose);

  // Export telemetry rows and bulk import rows target generated/uploaded files
  // instead of single user accounts.
  const isReportRow =
    log.entityType === "AuditExport" || log.action === "Audit.Exported";
  const isBulkImportRow = log.action === "User.BulkImported";
  // New rows store the import request id; rows written before that store the file name.
  const bulkImportTarget = (entityId?: string | null) =>
    !entityId
      ? t("audit.targetBulkImport")
      : /^\d+$/.test(entityId)
        ? t("audit.targetImportRequest", { id: entityId })
        : t("audit.targetFile", { fileName: entityId });

  const targetClassMatch = /(?:Class:\s*([^(]+)\(ID:\s*(\d+)\))/i.exec(
    log.details ?? "",
  );

  const handleCopyIp = () => {
    if (!log.ipAddress) return;
    navigator.clipboard.writeText(log.ipAddress);
    setCopiedIp(true);
    setTimeout(() => setCopiedIp(false), 2000);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={t("audit.modalTitle")}
      description={t("audit.modalDesc", { id: log.id })}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          {openError ? (
            <span role="alert" className="mr-auto text-xs text-danger">
              {openError}
            </span>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            {t("audit.modalClose")}
          </Button>
          {canOpen ? (
            <Button
              icon={ExternalLink}
              disabled={opening}
              onClick={() => void openTarget()}
            >
              {opening ? t("audit.openingTarget") : t("audit.openTarget")}
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="space-y-5">
        {/* Top Header Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 p-3.5">
          <div className="flex items-center gap-2.5">
            <AuditActionBadge action={log.action} />
            <span className="text-xs font-mono font-bold text-ink-muted bg-white px-2 py-0.5 rounded border border-line">
              ID #{log.id}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-ink-muted font-mono">
            <Calendar className="w-3.5 h-3.5 text-brand-600" />
            <span>{formatDateTime(log.createdAt, "HH:mm - DD/MM/YYYY")}</span>
          </div>
        </div>

        {/* Operator & Target Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Operator Card */}
          <div className="rounded-xl border border-line bg-white p-4 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ink-subtle mb-2.5">
              <User className="w-3.5 h-3.5 text-brand-600" />
              <span>{t("audit.colOperator")}</span>
            </div>
            <div className="space-y-1">
              <div className="font-bold text-ink text-sm">
                {log.actorName || t("audit.actorSystemEngine")}
              </div>
              <div className="text-xs text-ink-muted">
                {log.actorEmail || t("audit.actorAutomatedProcess")}
              </div>
              {log.actorUserId ? (
                <div className="pt-1">
                  <span className="inline-flex items-center text-[11px] font-mono text-ink-subtle bg-slate-50 px-2 py-0.5 rounded border border-line">
                    {t("audit.actorUser", { id: log.actorUserId })}
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          {/* Target Card */}
          <div className="rounded-xl border border-line bg-white p-4 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ink-subtle mb-2.5">
              <Shield className="w-3.5 h-3.5 text-brand-600" />
              <span>{t("audit.colTarget")}</span>
            </div>
            <div className="space-y-1">
              <div className="font-bold text-ink text-sm">
                {isReportRow
                  ? t("audit.targetAuditReport")
                  : isBulkImportRow
                    ? t("audit.targetBulkImport")
                    : log.entityName ||
                      log.entityEmail ||
                      formatAuditEntity(log.entityType, log.entityId)}
              </div>
              <div className="text-xs text-ink-muted">
                {isReportRow
                  ? log.entityId || t("audit.targetExportFile")
                  : isBulkImportRow
                    ? bulkImportTarget(log.entityId)
                    : log.entityEmail || "—"}
              </div>
              <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-semibold text-brand-800 bg-brand-50 px-2 py-0.5 rounded border border-brand-100">
                  {isReportRow
                    ? t("audit.entities.auditExport")
                    : isBulkImportRow
                      ? t("audit.entities.bulkImportRequest")
                      : formatAuditEntity(log.entityType, null)}
                </span>
                {log.entityId && !isReportRow && !isBulkImportRow ? (
                  <span className="font-mono text-ink-subtle">
                    #{log.entityId}
                  </span>
                ) : null}
              </div>
              {targetClassMatch ? (
                <div className="pt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-ink-subtle">
                    {t("audit.targetClassLabel")}:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate(
                        `/admin/academic/classes/${targetClassMatch[2]}/students`,
                      );
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:text-brand-900 bg-brand-50 hover:bg-brand-100/80 px-2 py-0.5 rounded border border-brand-200 transition-colors"
                    title={t("audit.openClassTooltip", {
                      id: targetClassMatch[2],
                    })}
                  >
                    <span>{targetClassMatch[1].trim()}</span>
                    <ExternalLink className="w-3 h-3 text-brand-700 shrink-0" />
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Change Diff Section */}
        <div className="rounded-xl border border-line bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ink-subtle mb-2.5">
            <Layers className="w-3.5 h-3.5 text-brand-600" />
            <span>{t("audit.colModifications")}</span>
          </div>
          <div className="rounded-lg bg-surface-2 p-3 border border-line/60">
            <AuditFormattedDetails details={log.details} compact={false} />
          </div>
        </div>

        {/* Network & Provenance Info */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white p-3.5 text-xs text-ink-muted">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-slate-500" />
            <span className="font-semibold text-ink">
              {t("audit.sourceIpLabel")}
            </span>
            <span className="font-mono text-ink-muted bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
              {formatAuditIp(log.ipAddress)}
            </span>
            {log.ipAddress ? (
              <button
                type="button"
                onClick={handleCopyIp}
                title={t("audit.copyIp")}
                className="inline-flex items-center gap-1 text-brand-700 hover:text-brand-900 transition-colors ml-1 p-1 rounded hover:bg-brand-50"
              >
                {copiedIp ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-[11px] text-emerald-700">
                      {t("audit.copied")}
                    </span>
                  </>
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            ) : null}
          </div>

          <span className="text-[11px] text-ink-subtle">
            {t("audit.verifiedLog")}
          </span>
        </div>
      </div>
    </Modal>
  );
}
