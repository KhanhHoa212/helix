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
  AttendanceHistoryRow,
  AttendanceHistoryFilters,
  AttendanceExport,
} from "@/features/attendance/types";

export const attendanceApi = {
  saveSheet: async (
    sessionId: number,
    marks: Array<{
      studentId: number;
      status: "Present" | "Absent";
      note: string | null;
      expectedUpdatedAt?: string | null;
    }>,
  ) =>
    (
      await client.put<{ saved: number }>(
        `/attendance/sessions/${sessionId}/sheet`,
        { marks },
      )
    ).data,

  history: async (
    classId: number,
    params: AttendanceHistoryFilters & PaginationParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<AttendanceHistoryRow>> =>
    (
      await client.get<PagedResponse<AttendanceHistoryRow>>(
        `/attendance/classes/${classId}/history`,
        { ...config, params },
      )
    ).data,
  requestExport: async (
    classId: number,
    filters: AttendanceHistoryFilters & {
      fromDate: string;
      toDate: string;
      requestKey: string;
      language: string;
    },
  ): Promise<AttendanceExport> =>
    (
      await client.post<AttendanceExport>(
        `/attendance/classes/${classId}/exports`,
        filters,
      )
    ).data,
  exportStatus: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<AttendanceExport> =>
    (await client.get<AttendanceExport>(`/attendance/exports/${id}`, config))
      .data,
  exportDownload: async (id: number): Promise<{ url: string }> =>
    (await client.get<{ url: string }>(`/attendance/exports/${id}/download`))
      .data,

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
