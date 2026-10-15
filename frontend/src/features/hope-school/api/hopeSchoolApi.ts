import axiosInstance from "@/shared/api/client";
import type { PagedResponse } from "@/shared/types/api";
import type {
  HopeSchoolSummary,
  HopeSchoolStudentTracking,
  HopeSchoolStudentsTrackingParams,
  HopeSchoolProgram,
  HopeSchoolProgramsParams,
} from "../types";

export const hopeSchoolApi = {
  getSummary: async () => {
    const res = await axiosInstance.get<HopeSchoolSummary>(
      "/hope-school/summary",
    );
    return res.data;
  },

  getStudents: async (params: HopeSchoolStudentsTrackingParams = {}) => {
    const res = await axiosInstance.get<
      PagedResponse<HopeSchoolStudentTracking>
    >("/hope-school/students", { params });
    return res.data;
  },

  getPrograms: async (params: HopeSchoolProgramsParams = {}) => {
    const res = await axiosInstance.get<PagedResponse<HopeSchoolProgram>>(
      "/hope-school/programs",
      { params },
    );
    return res.data;
  },
};
