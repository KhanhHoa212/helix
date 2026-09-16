export type UserRole =
  | "Admin"
  | "Coordinator"
  | "Mentor"
  | "Student"
  | "HopeSchoolRepresentative";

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
