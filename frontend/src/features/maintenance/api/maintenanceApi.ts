import client from "@/shared/api/client";
import type {
  CancelMaintenanceScheduleRequest,
  MaintenanceSchedule,
  SaveMaintenanceScheduleRequest,
  UpcomingMaintenance,
} from "../types";

export const maintenanceQueryKeys = {
  schedule: ["maintenance", "schedule"] as const,
  upcoming: ["maintenance", "upcoming"] as const,
};

export const maintenanceApi = {
  getSchedule: async (): Promise<MaintenanceSchedule> =>
    (await client.get<MaintenanceSchedule>("/maintenance/schedule")).data,

  saveSchedule: async (
    request: SaveMaintenanceScheduleRequest,
  ): Promise<MaintenanceSchedule> =>
    (await client.put<MaintenanceSchedule>("/maintenance/schedule", request))
      .data,

  cancelSchedule: async (
    request: CancelMaintenanceScheduleRequest,
  ): Promise<MaintenanceSchedule> =>
    (
      await client.post<MaintenanceSchedule>(
        "/maintenance/schedule/cancel",
        request,
      )
    ).data,

  getUpcoming: async (): Promise<{ schedule: UpcomingMaintenance | null }> =>
    (
      await client.get<{ schedule: UpcomingMaintenance | null }>(
        "/maintenance/upcoming",
      )
    ).data,
};
