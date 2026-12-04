import type { UserRole, UserStatus } from "@/features/auth/types";

/** Mirrors backend `AccountProfileDto`: the signed-in user's own account, never other users. */
export interface AccountProfile {
  id: number;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  status: UserStatus;
  avatarUrl: string | null;
  hasUploadedAvatar: boolean;
  hasPassword: boolean;
  isGoogleLinked: boolean;
  /** False for students: their name comes from the Hope School import. */
  canEditFullName: boolean;
  createdAt: string;
  uiTheme?: string | null;
  navLayout?: string | null;
}

export interface AccountPreferences {
  uiTheme: string | null;
  navLayout: string | null;
}

export interface UpdateAccountPreferencesInput {
  uiTheme?: string | null;
  navLayout?: string | null;
}

export interface UpdateAccountInput {
  /** Omit (undefined) to keep the current name. */
  fullName?: string;
  phone: string | null;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

/** Result of every call that ended the other sessions and renewed this one. */
export interface SessionRenewal {
  otherSessionsEnded: number;
}

/** Upload limit enforced again by the server (`AccountAvatar.MaxBytes`). */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_ACCEPT = "image/jpeg,image/png,image/webp";
