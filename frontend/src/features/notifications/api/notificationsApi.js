import client from "../../../shared/api/client";
export const notificationsApi = {
  list: async (config = {}) =>
    (await client.get("/notifications", config)).data,
};
