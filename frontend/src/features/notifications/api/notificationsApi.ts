import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";

export const notificationsApi = {
  list: async (config: ApiRequestConfig = {}): Promise<string> =>
    (await client.get<string>("/notifications", config)).data,
};
