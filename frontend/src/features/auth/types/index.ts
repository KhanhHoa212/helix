export const USER_ROLES = [
  "Admin",
  "Coordinator",
  "Mentor",
  "Student",
  "HopeSchoolRepresentative",
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export function isUserRole(value: unknown): value is UserRole {
  return (
    typeof value === "string" &&
    (USER_ROLES as readonly string[]).includes(value)
  );
}

export type UserStatus = "Active" | "Inactive" | "Pending";

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  avatarUrl?: string | null;
}

export interface AuthSession {
  isAuthenticated?: boolean;
  accessToken: string;
  user: AuthUser;
}

export interface RefreshSession {
  isAuthenticated: boolean;
  accessToken?: string;
  user?: AuthUser;
}
