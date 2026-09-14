import client from "../../../shared/api/client";
export const learningProfilesApi = {
  getMine: async (config = {}) =>
    (await client.get("/learningprofiles/me", config)).data,
  updateMine: async (input, config = {}) =>
    (await client.put("/learningprofiles/me", input, config)).data,
};
