import client from "../../../shared/api/client";
export const lookupsApi = {
  learningLevels: async (config = {}) =>
    (await client.get("/lookups/learning-levels", config)).data,
  deviceOptions: async (config = {}) =>
    (await client.get("/lookups/device-options", config)).data,
  scheduleOptions: async (config = {}) =>
    (await client.get("/lookups/schedule-options", config)).data,
  skillAreas: async (config = {}) =>
    (await client.get("/skillareas", config)).data,
};
