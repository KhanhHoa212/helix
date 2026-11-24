import axiosInstance from "@/shared/api/client";
import { apiErrorFromBlobResponse } from "@/shared/api/apiError";
import type { PagedResponse } from "@/shared/types/api";
import type {
  HopeSchoolSummary,
  HopeSchoolStudentTracking,
  HopeSchoolStudentsTrackingParams,
  HopeSchoolProgramLookup,
  HopeSchoolFilterProgram,
  HopeSchoolStudentDetail,
  HopeClassAssignment,
  HopeClassCard,
  HopeClassDetail,
  HopeClassesParams,
  HopeClassMaterial,
  HopeAttention,
  HopeSessionDetail,
  HopeStudentAttendance,
  HopeStudentGradebook,
  HopeToday,
  ReportStudentDetail,
} from "../types";

export const hopeSchoolApi = {
  getSummary: async (signal?: AbortSignal) => {
    const res = await axiosInstance.get<HopeSchoolSummary>(
      "/hope-school/summary",
      { signal },
    );
    return res.data;
  },

  getStudents: async (
    params: HopeSchoolStudentsTrackingParams = {},
    signal?: AbortSignal,
  ) => {
    const res = await axiosInstance.get<
      PagedResponse<HopeSchoolStudentTracking>
    >("/hope-school/students", { params, signal });
    return res.data;
  },

  /** Excel file of the student list with the given filters (no paging). */
  exportStudents: async (
    params: Omit<
      HopeSchoolStudentsTrackingParams,
      "pageNumber" | "pageSize"
    > & {
      language?: string;
    },
  ) => {
    try {
      const res = await axiosInstance.get<Blob>(
        "/hope-school/students/export",
        { params, responseType: "blob" },
      );
      return res.data;
    } catch (error) {
      throw await apiErrorFromBlobResponse(error);
    }
  },

  // ── Dashboard widgets and student history ──────────────────────

  getToday: async (signal?: AbortSignal) => {
    const res = await axiosInstance.get<HopeToday>("/hope-school/today", {
      signal,
    });
    return res.data;
  },

  getAttention: async (signal?: AbortSignal) => {
    const res = await axiosInstance.get<HopeAttention>(
      "/hope-school/attention",
      { signal },
    );
    return res.data;
  },

  getStudentAttendance: async (studentId: number, signal?: AbortSignal) => {
    const res = await axiosInstance.get<HopeStudentAttendance>(
      `/hope-school/students/${studentId}/attendance`,
      { signal },
    );
    return res.data;
  },

  getStudentGradebook: async (studentId: number, signal?: AbortSignal) => {
    const res = await axiosInstance.get<HopeStudentGradebook>(
      `/hope-school/students/${studentId}/gradebook`,
      { signal },
    );
    return res.data;
  },

  // ── Read-only class workspace ──────────────────────────────────

  getClasses: async (params: HopeClassesParams = {}, signal?: AbortSignal) => {
    const res = await axiosInstance.get<PagedResponse<HopeClassCard>>(
      "/hope-school/classes",
      { params, signal },
    );
    return res.data;
  },

  getClass: async (classId: number, signal?: AbortSignal) => {
    const res = await axiosInstance.get<HopeClassDetail>(
      `/hope-school/classes/${classId}`,
      { signal },
    );
    return res.data;
  },

  getClassSession: async (
    classId: number,
    sessionId: number,
    signal?: AbortSignal,
  ) => {
    const res = await axiosInstance.get<HopeSessionDetail>(
      `/hope-school/classes/${classId}/sessions/${sessionId}`,
      { signal },
    );
    return res.data;
  },

  /** Every material of the class (class-wide and per lesson), no paging. */
  getClassMaterials: async (classId: number, signal?: AbortSignal) => {
    const res = await axiosInstance.get<HopeClassMaterial[]>(
      `/hope-school/classes/${classId}/materials`,
      { signal },
    );
    return res.data;
  },

  /** Every assignment of the class with each student's result, no paging. */
  getClassAssignments: async (classId: number, signal?: AbortSignal) => {
    const res = await axiosInstance.get<HopeClassAssignment[]>(
      `/hope-school/classes/${classId}/assignments`,
      { signal },
    );
    return res.data;
  },

  /** Every lesson and assignment of one student inside one class. */
  getClassStudent: async (
    classId: number,
    studentId: number,
    signal?: AbortSignal,
  ) => {
    const res = await axiosInstance.get<ReportStudentDetail>(
      `/hope-school/classes/${classId}/students/${studentId}`,
      { signal },
    );
    return res.data;
  },

  /** Short-lived URL to preview (inline) or download (attachment) a class material. */
  getClassMaterialUrl: async (
    classId: number,
    materialId: number,
    download: boolean,
  ) => {
    const res = await axiosInstance.get<{ url: string }>(
      `/hope-school/classes/${classId}/materials/${materialId}/access-url`,
      { params: { download } },
    );
    return res.data.url;
  },

  exportClass: async (classId: number, language: string) => {
    try {
      const res = await axiosInstance.get<Blob>(
        `/hope-school/classes/${classId}/export`,
        { params: { language }, responseType: "blob" },
      );
      return res.data;
    } catch (error) {
      throw await apiErrorFromBlobResponse(error);
    }
  },

  getStudent: async (studentId: number, signal?: AbortSignal) => {
    const res = await axiosInstance.get<HopeSchoolStudentDetail>(
      `/hope-school/students/${studentId}`,
      { signal },
    );
    return res.data;
  },

  getFilterOptions: async (signal?: AbortSignal) => {
    const res = await axiosInstance.get<HopeSchoolFilterProgram[]>(
      "/hope-school/programs/filter-options",
      { signal },
    );
    return res.data;
  },

  getProgramsLookup: async (signal?: AbortSignal) => {
    const res = await axiosInstance.get<HopeSchoolProgramLookup[]>(
      "/hope-school/programs/lookup",
      { signal },
    );
    return res.data;
  },
};
