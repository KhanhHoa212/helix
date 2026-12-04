import client, {
  getAuthSessionVersion,
  setAccessTokenIfCurrent,
} from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type {
  AccountPreferences,
  AccountProfile,
  ChangePasswordInput,
  SessionRenewal,
  UpdateAccountInput,
  UpdateAccountPreferencesInput,
} from "@/features/account/types";

export const accountKeys = {
  all: ["account"] as const,
  me: (userId: number) => ["account", userId, "me"] as const,
};

interface RenewalResponse {
  accessToken: string;
  otherSessionsEnded: number;
}

/**
 * Password changes and "sign out other devices" end every session, this one included, and the
 * server returns a fresh access token (the refresh cookie is replaced by the response). Adopt it
 * only if the user did not sign out or switch account while the request was in flight.
 */
async function postRenewal(
  url: string,
  body: unknown,
  config: ApiRequestConfig,
): Promise<SessionRenewal> {
  const version = getAuthSessionVersion();
  const { data } = await client.post<RenewalResponse>(url, body, config);
  setAccessTokenIfCurrent(data.accessToken, version);
  return { otherSessionsEnded: data.otherSessionsEnded };
}

export const accountApi = {
  getMe: async (config: ApiRequestConfig = {}): Promise<AccountProfile> =>
    (await client.get<AccountProfile>("/account/me", config)).data,

  updateMe: async (
    input: UpdateAccountInput,
    config: ApiRequestConfig = {},
  ): Promise<AccountProfile> =>
    (await client.put<AccountProfile>("/account/me", input, config)).data,

  updatePreferences: async (
    input: UpdateAccountPreferencesInput,
    config: ApiRequestConfig = {},
  ): Promise<AccountPreferences> =>
    (
      await client.put<AccountPreferences>(
        "/account/preferences",
        input,
        config,
      )
    ).data,

  uploadAvatar: async (
    file: Blob,
    fileName: string,
    config: ApiRequestConfig = {},
  ): Promise<AccountProfile> => {
    const form = new FormData();
    form.append("file", file, fileName);
    return (await client.post<AccountProfile>("/account/avatar", form, config))
      .data;
  },

  removeAvatar: async (
    config: ApiRequestConfig = {},
  ): Promise<AccountProfile> =>
    (await client.delete<AccountProfile>("/account/avatar", config)).data,

  changePassword: (input: ChangePasswordInput, config: ApiRequestConfig = {}) =>
    postRenewal("/account/change-password", input, config),

  setPassword: (newPassword: string, config: ApiRequestConfig = {}) =>
    postRenewal("/account/set-password", { newPassword }, config),

  signOutOtherDevices: (config: ApiRequestConfig = {}) =>
    postRenewal("/account/sessions/sign-out-others", null, config),
};
