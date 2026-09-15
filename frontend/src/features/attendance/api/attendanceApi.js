import client from "../../../shared/api/client";
export const attendanceApi = {
  list: async (sessionId, params = {}, config = {}) =>
    (
      await client.get(`/attendance/sessions/${sessionId}`, {
        ...config,
        params,
      })
    ).data,
  update: async (sessionId, studentId, input, config = {}) =>
    (
      await client.put(
        `/attendance/sessions/${sessionId}/students/${studentId}`,
        input,
        config,
      )
    ).data,
};
