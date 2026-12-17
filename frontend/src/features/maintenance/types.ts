export interface MaintenanceSchedule {
  version: string | null;
  startsAt: string | null;
  endsAt: string | null;
  message: string | null;
}

export interface UpcomingMaintenance {
  startsAt: string;
  endsAt: string;
  message: string | null;
}

export interface SaveMaintenanceScheduleRequest {
  expectedVersion: string | null;
  startsAt: string;
  endsAt: string;
  message: string | null;
}

export interface CancelMaintenanceScheduleRequest {
  expectedVersion: string | null;
}
