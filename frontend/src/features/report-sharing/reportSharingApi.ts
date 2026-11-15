import axiosInstance from "@/shared/api/client";

/** Whether a program's Hope School report is shared (coordinator/admin switch). */
export interface ProgramReportSharing {
  programId: number;
  programName: string;
  programStatus: string;
  shared: boolean;
}

/** Shared contract used by the coordinator program panel; endpoints are Coordinator/Admin only. */
export const reportSharingApi = {
  get: async (programId: number, signal?: AbortSignal) => {
    const res = await axiosInstance.get<ProgramReportSharing>(
      `/hope-school/programs/${programId}/report-sharing`,
      { signal },
    );
    return res.data;
  },

  set: async (programId: number, shared: boolean) => {
    const res = await axiosInstance.put<ProgramReportSharing>(
      `/hope-school/programs/${programId}/report-sharing`,
      { shared },
    );
    return res.data;
  },
};
