import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";

/** Severity of one block. `Off`: the worker does not run on this server, which is not a fault. */
export type MonitoringStatus =
  | "Healthy"
  | "Warning"
  | "Critical"
  | "Off"
  | "Unknown";

export type MonitoringQueueKey =
  | "email"
  | "aiFeedback"
  | "scheduledAssignments"
  | "attendanceExport"
  | "catalogImport"
  | "googleCalendar"
  | "fileCleanup"
  | "sessionCleanup";

export type MonitoringReason =
  | "stuck"
  | "slow"
  | "stalled"
  | "failed"
  | "overdue"
  | "needsReconnect"
  | "backlog"
  | "workersOff";

export interface MonitoringQueue {
  key: MonitoringQueueKey;
  status: MonitoringStatus;
  reason: MonitoringReason | null;
  waiting: number;
  failed24h: number;
  completed24h: number;
  attention: number;
  oldestWaitingSeconds: number | null;
  lastFailureKind: string | null;
  lastFailureAt: string | null;
}

export interface MonitoringSecurityCounts {
  loginFailed: number;
  accountLocked: number;
  tokenReuse: number;
  passwordReset: number;
}

export interface SystemMonitoring {
  checkedAt: string;
  overall: MonitoringStatus;
  workersEnabled: boolean;
  calendarConfigured: boolean;
  pronunciationEnabled: boolean;
  database: { status: MonitoringStatus; latencyMs: number | null };
  queues: MonitoringQueue[];
  security: {
    status: MonitoringStatus;
    today: MonitoringSecurityCounts;
    week: MonitoringSecurityCounts;
  };
  people: {
    activeUsers: number;
    activeByRole: Partial<Record<string, number>>;
    lockedAccounts: number;
    pendingAccounts: number;
    pendingImportBatches: number;
    oldestPendingImportAt: string | null;
  };
  signIns: { day: string; succeeded: number; failed: number }[];
  recentFailures: { source: MonitoringQueueKey; occurredAt: string; kind: string }[];
}

export const systemMonitoringApi = {
  get: async (config: ApiRequestConfig = {}): Promise<SystemMonitoring> =>
    (await client.get<SystemMonitoring>("/system-monitoring", config)).data,
};
