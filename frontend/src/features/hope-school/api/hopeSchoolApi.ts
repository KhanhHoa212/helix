import axiosInstance from "@/shared/api/client";
import type { PagedResponse } from "@/shared/types/api";
import type {
  HopeSchoolSummary,
  HopeSchoolStudentTracking,
  HopeSchoolStudentsTrackingParams,
  HopeSchoolProgram,
  HopeSchoolProgramsParams,
  HopeSchoolProgramLookup,
  HopeSchoolFilterProgram,
  HopeSchoolStudentDetail,
  ProgramReport,
  SharedProgramReport,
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
    const res = await axiosInstance.get<Blob>("/hope-school/students/export", {
      params,
      responseType: "blob",
    });
    return res.data;
  },

  /** Programs a coordinator has shared with Hope School (Active or Completed). */
  getSharedReports: async (signal?: AbortSignal) => {
    const res = await axiosInstance.get<SharedProgramReport[]>(
      "/hope-school/reports/programs",
      { signal },
    );
    return res.data;
  },

  getProgramReport: async (programId: number, signal?: AbortSignal) => {
    const res = await axiosInstance.get<ProgramReport>(
      `/hope-school/reports/programs/${programId}`,
      { signal },
    );
    return res.data;
  },

  exportProgramReport: async (programId: number, language: string) => {
    const res = await axiosInstance.get<Blob>(
      `/hope-school/reports/programs/${programId}/export`,
      { params: { language }, responseType: "blob" },
    );
    return res.data;
  },

  getStudent: async (studentId: number, signal?: AbortSignal) => {
    const res = await axiosInstance.get<HopeSchoolStudentDetail>(
      `/hope-school/students/${studentId}`,
      { signal },
    );
    return res.data;
  },

  getPrograms: async (
    params: HopeSchoolProgramsParams = {},
    signal?: AbortSignal,
  ) => {
    const res = await axiosInstance.get<PagedResponse<HopeSchoolProgram>>(
      "/hope-school/programs",
      { params, signal },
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
