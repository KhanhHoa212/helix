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
  | "sessionCleanup"
  | "pronunciation";

export type MonitoringReason =
  | "stuck"
  | "slow"
  | "stalled"
  | "failed"
  | "overdue"
  | "needsReconnect"
  | "backlog"
  | "workersOff"
  | "paused"
  | "busy";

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

/** Database block. `reason`: what pushed it out of Healthy. Size and connections are null when the database could not be read. */
export interface MonitoringDatabase {
  status: MonitoringStatus;
  latencyMs: number | null;
  reason: "slow" | "size" | "connections" | null;
  sizeBytes: number | null;
  /** Null when no plan limit is configured on the server. */
  sizeLimitBytes: number | null;
  connections: number | null;
  connectionLimit: number | null;
}

/** API requests of the last minutes, counted in memory by this server since it started. */
export interface MonitoringRequests {
  windowMinutes: number;
  total: number;
  serverErrors: number;
  slow: number;
  rateLimited: number;
  serverErrorsSinceStart: number;
  lastServerErrorAt: string | null;
  /** Method and route template, e.g. "POST api/assignments/{id}/submit". */
  topErrorRoutes: { route: string; count: number }[];
}

export interface MonitoringServer {
  status: MonitoringStatus;
  reason: "errors" | "slow" | "rateLimited" | null;
  version: string;
  commit: string | null;
  environment: string;
  startedAt: string;
  requests: MonitoringRequests;
}

export type MonitoringWorkerKey =
  | "email"
  | "aiFeedback"
  | "scheduledAssignments"
  | "attendanceExport"
  | "attendanceFinalization"
  | "fileCleanup"
  | "sessionCleanup"
  | "googleCalendar"
  | "pronunciation"
  | "assistantRetention"
  | "auditArchive"
  | "selfStudyAi"
  | "selfStudyBankWarmer"
  | "aiUsage"
  | "exerciseTopics";

/** One background worker of the server that answered. */
export interface MonitoringWorker {
  key: MonitoringWorkerKey;
  status: MonitoringStatus;
  reason: "stopped" | "silent" | "failing" | "workersOff" | null;
  lastLoopAt: string | null;
  /** Seconds between rounds; null for a worker that only wakes for work. */
  intervalSeconds: number | null;
  silentAfterSeconds: number | null;
  lastFailureAt: string | null;
  lastFailureType: string | null;
  consecutiveFailures: number;
  stoppedWith: string | null;
}

export type AiFailureKind = "quota" | "auth" | "rejected" | "unavailable" | "timeout";

/** Gemini calls of the server that answered (HTTP attempts, so retries count). */
export interface MonitoringAi {
  status: MonitoringStatus;
  reason: "down" | "auth" | "quota" | "failing" | "noCalls" | "notConfigured" | null;
  traffic: {
    windowMinutes: number;
    calls: number;
    failures: number;
    quotaLimited: number;
    authFailures: number;
    rejected: number;
    unavailable: number;
    timeouts: number;
    averageMs: number | null;
    callsSinceStart: number;
    failuresSinceStart: number;
    lastSuccessAt: string | null;
    lastFailureAt: string | null;
    lastFailureKind: AiFailureKind | null;
    consecutiveFailures: number;
    models: { model: string; calls: number; failures: number }[];
  };
}

export interface SystemMonitoring {
  checkedAt: string;
  overall: MonitoringStatus;
  workersEnabled: boolean;
  calendarConfigured: boolean;
  pronunciationEnabled: boolean;
  database: MonitoringDatabase;
  server: MonitoringServer;
  workers: MonitoringWorker[];
  ai: MonitoringAi;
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
    /** Accounts not locked now with wrong passwords in a row counted in the last 24 hours, and those attempts. */
    failingSignInAccounts: number;
    failingSignInAttempts: number;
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
