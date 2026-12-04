import client from "@/shared/api/client";
import type { MonitoringStatus } from "@/features/admin/api/systemMonitoringApi";
import type { ApiRequestConfig } from "@/shared/types/api";

/** Roles with a monitoring page; administrators use the system page and students have none. */
export type RoleMonitoringRole = "coordinator" | "mentor" | "hopeSchool";

export type RoleMonitoringKey =
  | "attendance"
  | "grading"
  | "aiFeedback"
  | "scheduledAssignments"
  | "attendanceExports"
  | "googleCalendar"
  | "importReviews"
  | "questionBank"
  | "studentLists"
  | "attendanceRisk"
  | "missedWork";

/** The four counts every function shares; what each means depends on the key (see the backend's RoleMonitoringCounts). */
export type RoleMonitoringField = "waiting" | "attention" | "failed" | "done";

/** One function the signed-in role uses, with the admin page's status language. */
export interface RoleMonitoringItem {
  key: RoleMonitoringKey;
  status: MonitoringStatus;
  reason: string | null;
  waiting: number;
  attention: number;
  failed: number;
  done: number;
  stuck: number;
  at: string | null;
}

export type RoleMonitoringFlowKey = "grading" | "attendance" | "submissions";

/** One Vietnam day of a trend; what `first` and `second` count depends on the flow (see the backend's RoleMonitoringFlowDto). */
export interface RoleMonitoringDay {
  day: string;
  first: number;
  second: number;
}

export interface RoleMonitoringFlow {
  key: RoleMonitoringFlowKey;
  /** Every day of the window, oldest first. */
  days: RoleMonitoringDay[];
}

export interface RoleMonitoring {
  role: RoleMonitoringRole;
  checkedAt: string;
  overall: MonitoringStatus;
  /** False on a server without background workers (local development): their functions read Off. */
  workersEnabled: boolean;
  items: RoleMonitoringItem[];
  /** Daily trends of the role. */
  trend: RoleMonitoringFlow[];
}

export const roleMonitoringApi = {
  get: async (config?: ApiRequestConfig) =>
    (await client.get<RoleMonitoring>("/role-monitoring", config)).data,
};
