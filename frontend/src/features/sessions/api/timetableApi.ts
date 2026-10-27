import client from "@/shared/api/client";
import { useApiResource } from "@/shared/hooks/useApiResource";

export interface TimetableSlot {
  number: number;
  startTime: string;
  endTime: string;
}

export interface TimetableConfiguration {
  version: string | null;
  slots: TimetableSlot[];
  isDefault?: boolean;
}

export const timetableConfigurationKey = [
  "timetable",
  "configuration",
] as const;
export const timetableApi = {
  get: async (signal?: AbortSignal): Promise<TimetableConfiguration> =>
    (
      await client.get<TimetableConfiguration>("/timetable/configuration", {
        signal,
      })
    ).data,
  save: async (input: {
    expectedVersion: string | null;
    slots: TimetableSlot[];
  }): Promise<TimetableConfiguration> =>
    (
      await client.put<TimetableConfiguration>(
        "/timetable/configuration",
        input,
      )
    ).data,
};

export function useTimetableConfiguration() {
  return useApiResource((signal) => timetableApi.get(signal), [], {
    queryKey: timetableConfigurationKey,
    refetchOnWindowFocus: "always",
    refetchInterval: 30_000,
  });
}

export { slotTime, matchesSlot } from "@/features/sessions/timetableModel";
