import axios from "axios";
import axiosInstance from "@/shared/api/axiosInstance";
import type {
  AccessUrlResponse,
  AttendanceStatus,
  AssignmentAttachmentDto,
  AssignmentDto,
  AssignmentInput,
  AssignmentListParams,
  AssignmentOptions,
  AssignmentPage,
  AttendanceDto,
  GradeHistoryDto,
  MaterialDto,
  MaterialPage,
  SessionDto,
  SessionListParams,
  SessionMaterialDto,
  SessionPage,
  SubmissionDto,
  SubmissionPage,
} from "@/features/mentor/learning/types";

export const mentorLearningApi = {
  async sessions(params: SessionListParams): Promise<SessionPage> {
    return (await axiosInstance.get<SessionPage>("/sessions", { params })).data;
  },
  async completeSession(session: SessionDto): Promise<SessionDto> {
    return (
      await axiosInstance.post<SessionDto>(`/sessions/${session.id}/complete`, {
        expectedUpdatedAt: session.updatedAt,
      })
    ).data;
  },
  async updateTeachingDetails(
    session: SessionDto,
    input: { meetingLink?: string; recordingLink?: string; notes?: string },
  ): Promise<SessionDto> {
    return (
      await axiosInstance.put<SessionDto>(
        `/sessions/${session.id}/teaching-details`,
        {
          ...input,
          expectedUpdatedAt: session.updatedAt,
        },
      )
    ).data;
  },
  async attendance(sessionId: number): Promise<AttendanceDto[]> {
    return (
      await axiosInstance.get<AttendanceDto[]>(
        `/attendance/sessions/${sessionId}`,
      )
    ).data;
  },
  async recordAttendance(
    attendance: AttendanceDto,
    status: AttendanceStatus,
    note?: string,
  ): Promise<AttendanceDto> {
    return (
      await axiosInstance.put<AttendanceDto>(
        `/attendance/sessions/${attendance.sessionId}/students/${attendance.studentId}`,
        { status, note, expectedUpdatedAt: attendance.updatedAt },
      )
    ).data;
  },
  async uploadMaterial(form: FormData): Promise<MaterialDto> {
    return (
      await axiosInstance.post<MaterialDto>("/materials", form, {
        headers: { "Content-Type": "multipart/form-data" },
      })
    ).data;
  },
  async materials(classId: number): Promise<MaterialPage> {
    return (
      await axiosInstance.get<MaterialPage>("/materials", {
        params: { classId, pageSize: 100 },
      })
    ).data;
  },
  async sessionMaterials(sessionId: number): Promise<SessionMaterialDto[]> {
    return (
      await axiosInstance.get<SessionMaterialDto[]>(
        `/sessions/${sessionId}/materials`,
      )
    ).data;
  },
  async materialAccessUrl(materialId: number): Promise<AccessUrlResponse> {
    return (
      await axiosInstance.get<AccessUrlResponse>(
        `/materials/${materialId}/access-url`,
      )
    ).data;
  },
  async deleteMaterial(materialId: number): Promise<void> {
    try {
      await axiosInstance.delete(`/materials/${materialId}`);
    } catch (error) {
      // DELETE is idempotent for the UI: a stale cached item that is already
      // absent on the server has reached the requested final state.
      if (axios.isAxiosError(error) && error.response?.status === 404) return;
      throw error;
    }
  },
  async attachSessionMaterial(
    sessionId: number,
    materialId: number,
    displayOrder = 0,
  ): Promise<SessionMaterialDto> {
    return (
      await axiosInstance.post<SessionMaterialDto>(
        `/sessions/${sessionId}/materials/${materialId}`,
        { displayOrder },
      )
    ).data;
  },
  async detachSessionMaterial(
    sessionId: number,
    materialId: number,
  ): Promise<void> {
    await axiosInstance.delete(
      `/sessions/${sessionId}/materials/${materialId}`,
    );
  },
  async assignments(params: AssignmentListParams): Promise<AssignmentPage> {
    return (await axiosInstance.get<AssignmentPage>("/assignments", { params }))
      .data;
  },
  async assignmentOptions(): Promise<AssignmentOptions> {
    return (await axiosInstance.get<AssignmentOptions>("/assignments/options"))
      .data;
  },
  async createAssignment(input: AssignmentInput): Promise<AssignmentDto> {
    return (await axiosInstance.post<AssignmentDto>("/assignments", input))
      .data;
  },
  async updateAssignment(
    assignment: AssignmentDto,
    input: AssignmentInput,
  ): Promise<AssignmentDto> {
    return (
      await axiosInstance.put<AssignmentDto>(`/assignments/${assignment.id}`, {
        ...input,
        expectedUpdatedAt: assignment.updatedAt,
      })
    ).data;
  },
  async addAssignmentAttachment(
    assignmentId: number,
    file: File,
  ): Promise<AssignmentAttachmentDto> {
    const form = new FormData();
    form.append("file", file);
    return (
      await axiosInstance.post<AssignmentAttachmentDto>(
        `/assignments/${assignmentId}/attachments`,
        form,
        { headers: { "Content-Type": "multipart/form-data" } },
      )
    ).data;
  },
  async assignmentAttachments(
    assignmentId: number,
  ): Promise<AssignmentAttachmentDto[]> {
    return (
      await axiosInstance.get<AssignmentAttachmentDto[]>(
        `/assignments/${assignmentId}/attachments`,
      )
    ).data;
  },
  async assignmentAttachmentAccessUrl(
    assignmentId: number,
    attachmentId: number,
  ): Promise<AccessUrlResponse> {
    return (
      await axiosInstance.get<AccessUrlResponse>(
        `/assignments/${assignmentId}/attachments/${attachmentId}/access-url`,
      )
    ).data;
  },
  async deleteAssignmentAttachment(
    assignmentId: number,
    attachmentId: number,
  ): Promise<void> {
    await axiosInstance.delete(
      `/assignments/${assignmentId}/attachments/${attachmentId}`,
    );
  },
  async publish(assignment: AssignmentDto): Promise<AssignmentDto> {
    return (
      await axiosInstance.post<AssignmentDto>(
        `/assignments/${assignment.id}/publish`,
        { expectedUpdatedAt: assignment.updatedAt },
      )
    ).data;
  },
  async close(assignment: AssignmentDto): Promise<AssignmentDto> {
    return (
      await axiosInstance.post<AssignmentDto>(
        `/assignments/${assignment.id}/close`,
        { expectedUpdatedAt: assignment.updatedAt },
      )
    ).data;
  },
  async reopen(
    assignment: AssignmentDto,
    newDeadline: string,
  ): Promise<AssignmentDto> {
    return (
      await axiosInstance.post<AssignmentDto>(
        `/assignments/${assignment.id}/reopen`,
        {
          newDeadline,
          expectedUpdatedAt: assignment.updatedAt,
        },
      )
    ).data;
  },
  async submissions(
    assignmentId: number,
    pageNumber: number,
    pageSize = 10,
  ): Promise<SubmissionPage> {
    return (
      await axiosInstance.get<SubmissionPage>("/submissions", {
        params: { assignmentId, pageNumber, pageSize },
      })
    ).data;
  },
  async submissionFileAccessUrl(
    submissionId: number,
    fileId: number,
  ): Promise<AccessUrlResponse> {
    return (
      await axiosInstance.get<AccessUrlResponse>(
        `/submissions/${submissionId}/files/${fileId}/access-url`,
      )
    ).data;
  },
  async gradeHistory(submissionId: number): Promise<GradeHistoryDto[]> {
    return (
      await axiosInstance.get<GradeHistoryDto[]>(
        `/grades/submissions/${submissionId}/history`,
      )
    ).data;
  },
  async grade(
    submission: SubmissionDto,
    score: number,
    feedback: string,
    changeReason?: string,
  ): Promise<void> {
    await axiosInstance.post(`/grades/submissions/${submission.id}`, {
      score,
      feedback,
      changeReason,
      expectedSubmissionUpdatedAt: submission.updatedAt,
    });
  },
  async returnGrade(submission: SubmissionDto): Promise<void> {
    await axiosInstance.post(`/grades/submissions/${submission.id}/return`, {
      expectedSubmissionUpdatedAt: submission.updatedAt,
    });
  },
};
