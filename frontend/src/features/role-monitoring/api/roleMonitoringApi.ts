import client from "@/shared/api/client";
import type { MonitoringStatus } from "@/features/admin/api/systemMonitoringApi";
import type { ApiRequestConfig } from "@/shared/types/api";

export type RoleMonitoringRole =
  | "coordinator"
  | "mentor"
  | "student"
  | "hopeSchool";

export type RoleMonitoringKey =
  | "attendance"
  | "grading"
  | "aiFeedback"
  | "scheduledAssignments"
  | "attendanceExports"
  | "googleCalendar"
  | "importReviews"
  | "questionBank"
  | "assignments"
  | "absences"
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

export interface RoleMonitoring {
  role: RoleMonitoringRole;
  checkedAt: string;
  overall: MonitoringStatus;
  /** False on a server without background workers (local development): their functions read Off. */
  workersEnabled: boolean;
  items: RoleMonitoringItem[];
}

export const roleMonitoringApi = {
  get: async (config?: ApiRequestConfig) =>
    (await client.get<RoleMonitoring>("/role-monitoring", config)).data,
};
