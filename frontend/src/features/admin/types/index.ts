import type { UserRole, UserStatus } from "@/features/auth/types";
import type { PaginationParams } from "@/shared/types/api";

export interface User {
  id: number;
  fullName: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  status: UserStatus;
  avatarUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserListParams extends PaginationParams {
  searchTerm?: string;
  role?: UserRole | "";
  status?: UserStatus | "";
}

export interface CreateUserInput {
  fullName: string;
  email: string;
  password: string;
  role: UserRole;
  phone?: string | null;
}

export interface UpdateUserInput {
  fullName: string;
  phone?: string | null;
  role: UserRole;
  status: UserStatus;
}

export interface AuditLog {
  id: number;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  entityName?: string | null;
  entityEmail?: string | null;
  actorUserId?: number | null;
  actorName?: string | null;
  actorEmail?: string | null;
  details?: string | null;
  ipAddress?: string | null;
  createdAt: string;
}

export interface AuditLogParams extends PaginationParams {
  actorUserId?: number;
  action?: string;
  entityType?: string;
  from?: string;
  to?: string;
}
