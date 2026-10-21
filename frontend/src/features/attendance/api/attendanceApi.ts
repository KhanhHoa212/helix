import client from "@/shared/api/client";
import type {
  ApiRequestConfig,
  PagedResponse,
  PaginationParams,
} from "@/shared/types/api";
import type {
  Attendance,
  AttendanceInput,
  CourseAttendancePolicy,
  ClassAttendanceSummary,
} from "@/features/attendance/types";

export const attendanceApi = {
  getCoursePolicy: async (
    courseId: number,
    config: ApiRequestConfig = {},
  ): Promise<CourseAttendancePolicy> =>
    (
      await client.get<CourseAttendancePolicy>(
        `/attendance/courses/${courseId}/policy`,
        config,
      )
    ).data,
  setCoursePolicy: async (
    courseId: number,
    input: { maxAbsences: number | null; expectedUpdatedAt: string | null },
  ): Promise<CourseAttendancePolicy> =>
    (
      await client.put<CourseAttendancePolicy>(
        `/attendance/courses/${courseId}/policy`,
        input,
      )
    ).data,
  classSummary: async (
    classId: number,
    params: PaginationParams = {},
    config: ApiRequestConfig = {},
  ): Promise<ClassAttendanceSummary> =>
    (
      await client.get<ClassAttendanceSummary>(
        `/attendance/classes/${classId}/summary`,
        { ...config, params },
      )
    ).data,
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
