import client from "../../../shared/api/client";
export const gradesApi = {
  history: async (submissionId, config = {}) =>
    (await client.get(`/grades/submissions/${submissionId}/history`, config))
      .data,
  grade: async (submissionId, input, config = {}) =>
    (await client.post(`/grades/submissions/${submissionId}`, input, config))
      .data,
  returnResult: async (
    submissionId,
    expectedSubmissionUpdatedAt,
    config = {},
  ) =>
    (
      await client.post(
        `/grades/submissions/${submissionId}/return`,
        { expectedSubmissionUpdatedAt },
        config,
      )
    ).data,
};
