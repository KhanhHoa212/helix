import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { AuditLog } from "@/features/admin/types";
import {
  resolveAuditTarget,
  type AuditTarget,
} from "@/features/admin/utils/auditTarget";
import { getAdminApiErrorMessage } from "@/features/admin/hooks/useUsers";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { useTranslation } from "@/shared/i18n";

/**
 * Opens the page an audit row describes. Shared by the audit table and the details
 * modal so both resolve targets the same way. Session/attendance rows only store the
 * session id, so its class is looked up first.
 */
export function useOpenAuditTarget() {
  const { t } = useTranslation("admin");
  const navigate = useNavigate();
  const [openingId, setOpeningId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = async (log: AuditLog, beforeNavigate?: () => void) => {
    const target: AuditTarget = resolveAuditTarget(log);
    if (!target || openingId !== null) return;
    setError(null);
    if (target.kind === "route") {
      beforeNavigate?.();
      navigate(target.to);
      return;
    }
    setOpeningId(log.id);
    try {
      const session = await sessionsApi.get(target.sessionId);
      beforeNavigate?.();
      navigate(`/admin/academic/classes/${session.classId}/sessions`);
    } catch (cause) {
      setError(
        getAdminApiErrorMessage(cause, t("audit.openTargetUnavailable")),
      );
    } finally {
      setOpeningId(null);
    }
  };

  return {
    open,
    openingId,
    error,
    clearError: () => setError(null),
    canOpen: (log: AuditLog) => resolveAuditTarget(log) !== null,
  };
}
