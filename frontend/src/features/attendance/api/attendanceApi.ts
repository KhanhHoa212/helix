import client from "@/shared/api/client";
import type {
  ApiRequestConfig,
  PagedResponse,
  PaginationParams,
} from "@/shared/types/api";
import type { Attendance, AttendanceInput } from "@/features/attendance/types";

export const attendanceApi = {
  list: async (
    sessionId: number,
    params: PaginationParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<Attendance>> =>
    (
      await client.get<PagedResponse<Attendance>>(
        `/attendance/sessions/${sessionId}`,
        { ...config, params },
      )
    ).data,
  update: async (
    sessionId: number,
    studentId: number,
    input: AttendanceInput,
    config: ApiRequestConfig = {},
  ): Promise<Attendance> =>
    (
      await client.put<Attendance>(
        `/attendance/sessions/${sessionId}/students/${studentId}`,
        input,
        config,
      )
    ).data,
};
