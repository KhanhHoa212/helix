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
