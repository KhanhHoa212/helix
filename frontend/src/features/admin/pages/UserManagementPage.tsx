import { useState } from "react";
import { Pencil, UserPlus } from "lucide-react";
import {
  Button,
  DataTable,
  PageHeader,
  SearchField,
  Section,
  Toast,
  filterControlClassName,
  type DataTableColumn,
} from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import {
  EditUserModal,
  type UpdateUserFormData,
} from "@/features/admin/components/EditUserModal";
import {
  UserFormModal,
  type CreateUserFormData,
} from "@/features/admin/components/UserFormModal";
import {
  UserRoleBadge,
  UserStatusBadge,
} from "@/features/admin/components/UserBadges";
import {
  getAdminApiErrorMessage,
  useCreateUser,
  useSetUserStatus,
  useUpdateUser,
  useUsers,
} from "@/features/admin/hooks/useUsers";
import {
  USER_ROLES,
  USER_STATUSES,
  type UserDto,
  type UserListParams,
  type UserRole,
  type UserStatus,
} from "@/features/admin/types";
import { useAuth } from "@/features/auth/AuthContext";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { pageCount, pageItems } from "@/shared/hooks/useApiResource";
import type { FeedbackMessage } from "@/shared/types/api";

function toDayStartIso(date: string): string | undefined {
  if (!date) return undefined;
  return `${date}T00:00:00.000Z`;
}

function toDayEndIso(date: string): string | undefined {
  if (!date) return undefined;
  return `${date}T23:59:59.999Z`;
}

export default function UserManagementPage() {
  const { user: authUser } = useAuth();
  const [filters, setFilters] = useState<
    UserListParams & {
      searchTerm: string;
      role: UserRole | "";
      status: UserStatus | "";
      createdFrom: string;
      createdTo: string;
    }
  >({
    searchTerm: "",
    role: "",
    status: "",
    createdFrom: "",
    createdTo: "",
    pageNumber: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const [showCreate, setShowCreate] = useState(false);
  const [editingUser, setEditingUser] = useState<UserDto | null>(null);
  const [target, setTarget] = useState<UserDto | null>(null);
  const [notice, setNotice] = useState<FeedbackMessage | null>(null);

  const dateRangeInvalid =
    filters.createdFrom !== "" &&
    filters.createdTo !== "" &&
    filters.createdFrom > filters.createdTo;

  const usersQuery = useUsers({
    role: filters.role || undefined,
    status: filters.status || undefined,
    searchTerm: filters.searchTerm.trim() || undefined,
    createdFrom: toDayStartIso(filters.createdFrom),
    createdTo: dateRangeInvalid
      ? undefined
      : toDayEndIso(filters.createdTo),
    pageNumber: filters.pageNumber,
    pageSize: filters.pageSize,
  });
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const setUserStatus = useSetUserStatus();

  const changeFilter = <K extends keyof typeof filters>(
    key: K,
    value: (typeof filters)[K],
  ) => setFilters((current) => ({ ...current, [key]: value, pageNumber: 1 }));
  const resetFilters = () =>
    setFilters((current) => ({
      ...current,
      searchTerm: "",
      role: "",
      status: "",
      createdFrom: "",
      createdTo: "",
      pageNumber: 1,
    }));

  const handleCreate = async (data: CreateUserFormData) => {
    try {
      await createUser.mutateAsync({
        fullName: data.fullName,
        email: data.email,
        password: data.password,
        role: data.role,
        phone: data.phone || null,
      });
      setShowCreate(false);
      setNotice({ tone: "success", text: "User created." });
    } catch (error) {
      setNotice({
        tone: "danger",
        text: getAdminApiErrorMessage(error, "Could not create user."),
      });
    }
  };

  const handleUpdate = async (data: UpdateUserFormData) => {
    if (!editingUser) return;
    try {
      await updateUser.mutateAsync({
        id: editingUser.id,
        payload: {
          fullName: data.fullName,
          phone: data.phone || null,
          role: data.role,
          status: data.status,
        },
      });
      setEditingUser(null);
      setNotice({ tone: "success", text: "User updated." });
    } catch (error) {
      setNotice({
        tone: "danger",
        text: getAdminApiErrorMessage(error, "Could not update user."),
      });
    }
  };

  const changeStatus = async () => {
    if (!target) return;
    try {
      await setUserStatus.mutateAsync({
        id: target.id,
        status: target.status === "Active" ? "Inactive" : "Active",
      });
      setNotice({ tone: "success", text: "User status updated." });
      setTarget(null);
    } catch (error) {
      setNotice({
        tone: "danger",
        text: getAdminApiErrorMessage(error, "Could not update user status."),
      });
    }
  };

  const columns: DataTableColumn<UserDto>[] = [
    { key: "id", label: "ID" },
    {
      key: "fullName",
      label: "Name",
      render: (row) => (
        <div className="grid gap-1 [&>small]:text-[11px] [&>small]:text-ink-subtle [&>strong]:text-[13px] [&>strong]:text-ink">
          <strong>{row.fullName}</strong>
          <small>{row.email}</small>
        </div>
      ),
    },
    {
      key: "role",
      label: "Role",
      render: (row) => <UserRoleBadge role={row.role} />,
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <UserStatusBadge status={row.status} />,
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            icon={Pencil}
            onClick={() => setEditingUser(row)}
          >
            Edit
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setTarget(row)}>
            {row.status === "Active" ? "Deactivate" : "Activate"}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="ADMIN"
        title="User management"
        description="Create accounts, assign roles, and manage account status."
        actions={
          <Button icon={UserPlus} onClick={() => setShowCreate(true)}>
            Create user
          </Button>
        }
      />
      <Section>
        <div className="mb-[18px] flex flex-wrap items-center gap-2.5 max-sm:[&>*]:w-full">
          <SearchField
            value={filters.searchTerm}
            onChange={(value) => changeFilter("searchTerm", value)}
            placeholder="Search by name or email…"
          />
          <select
            className={filterControlClassName}
            aria-label="Filter by role"
            value={filters.role}
            onChange={(event) =>
              changeFilter("role", event.target.value as UserRole | "")
            }
          >
            <option value="">All roles</option>
            {USER_ROLES.map((role) => (
              <option key={role}>{role}</option>
            ))}
          </select>
          <select
            className={filterControlClassName}
            aria-label="Filter by status"
            value={filters.status}
            onChange={(event) =>
              changeFilter("status", event.target.value as UserStatus | "")
            }
          >
            <option value="">All statuses</option>
            {USER_STATUSES.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
          <input
            type="date"
            className={filterControlClassName}
            aria-label="Filter by created from date"
            value={filters.createdFrom}
            max={filters.createdTo || undefined}
            onChange={(event) => changeFilter("createdFrom", event.target.value)}
          />
          <input
            type="date"
            className={filterControlClassName}
            aria-label="Filter by created to date"
            value={filters.createdTo}
            min={filters.createdFrom || undefined}
            onChange={(event) => changeFilter("createdTo", event.target.value)}
          />
          <Button size="sm" variant="ghost" onClick={resetFilters}>
            Clear filters
          </Button>
        </div>
        {dateRangeInvalid ? (
          <p
            className="mb-3 text-xs font-medium text-[var(--red-700)]"
            role="alert"
          >
            End date must be on or after the start date. The end date filter
            is ignored until the range is valid.
          </p>
        ) : null}
        {usersQuery.isPending ? (
          <SkeletonState />
        ) : usersQuery.error ? (
          <ErrorState
            error={usersQuery.error as { message?: string } | null}
            onRetry={() => void usersQuery.refetch()}
          />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={pageItems(usersQuery.data)}
              emptyTitle="No users found"
              emptyText="Try changing the current filters."
            />
            <Pagination
              page={filters.pageNumber}
              totalPages={pageCount(usersQuery.data)}
              totalCount={usersQuery.data?.totalCount}
              pageSize={filters.pageSize}
              onChange={(pageNumber) =>
                setFilters((current) => ({ ...current, pageNumber }))
              }
              onPageSizeChange={(pageSize) =>
                setFilters((current) => ({
                  ...current,
                  pageSize,
                  pageNumber: 1,
                }))
              }
            />
          </>
        )}
      </Section>
      <UserFormModal
        isOpen={showCreate}
        isSubmitting={createUser.isPending}
        onClose={() => setShowCreate(false)}
        onSubmit={handleCreate}
      />
      <EditUserModal
        isOpen={Boolean(editingUser)}
        isSubmitting={updateUser.isPending}
        user={editingUser}
        isSelf={authUser?.id === editingUser?.id}
        onClose={() => setEditingUser(null)}
        onSubmit={handleUpdate}
      />
      <ConfirmDialog
        open={Boolean(target)}
        title={`${target?.status === "Active" ? "Deactivate" : "Activate"} user?`}
        description="The account access status will change immediately."
        confirmLabel={
          target?.status === "Active" ? "Deactivate user" : "Activate user"
        }
        busy={setUserStatus.isPending}
        onCancel={() => setTarget(null)}
        onConfirm={changeStatus}
      />
      {notice ? (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Toast>
      ) : null}
    </>
  );
}
