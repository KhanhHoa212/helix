import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Calendar,
  FileSpreadsheet,
  Mail,
  Menu as MenuIcon,
  Pencil,
  UserCheck,
  UserPlus,
  UserX,
} from "lucide-react";
import {
  Button,
  DataTable,
  PageHeader,
  SearchField,
  Section,
  Toast,
  type DataTableColumn,
} from "@/components/ui";
import ActionMenu, {
  type ActionMenuItem,
} from "@/components/common/ActionMenu";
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
import { RoleFilterDropdown } from "@/features/admin/components/RoleFilterDropdown";
import { StatusFilterDropdown } from "@/features/admin/components/StatusFilterDropdown";
import {
  getAdminApiErrorMessage,
  useCreateUser,
  useResendActivationEmail,
  useSetUserStatus,
  useUpdateUser,
  useUsers,
} from "@/features/admin/hooks/useUsers";
import {
  type UserDto,
  type UserListParams,
  type UserRole,
  type UserStatus,
} from "@/features/admin/types";
import { useAuth } from "@/features/auth/AuthContext";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { pageCount, pageItems } from "@/shared/hooks/useApiResource";
import { formatDate } from "@/shared/utils/date";
import type { FeedbackMessage } from "@/shared/types/api";

function toLocalDayIso(date: string, endOfDay = false): string | undefined {
  if (!date) return undefined;
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return undefined;
  const boundary = new Date(
    year,
    month - 1,
    day,
    endOfDay ? 23 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 999 : 0,
  );
  return boundary.toISOString();
}

export default function UserManagementPage() {
  const navigate = useNavigate();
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
  const debouncedSearchTerm = useDebounce(filters.searchTerm, 300);
  const [searchParams, setSearchParams] = useSearchParams();
  const [showCreate, setShowCreate] = useState(false);
  const isCreateOpen = showCreate || searchParams.get("create") === "true";
  const [editingUser, setEditingUser] = useState<UserDto | null>(null);
  const [target, setTarget] = useState<UserDto | null>(null);
  const [resendingUser, setResendingUser] = useState<UserDto | null>(null);
  const [notice, setNotice] = useState<FeedbackMessage | null>(null);

  const closeCreate = () => {
    setShowCreate(false);
    if (searchParams.get("create")) {
      const next = new URLSearchParams(searchParams);
      next.delete("create");
      setSearchParams(next, { replace: true, preventScrollReset: true });
    }
  };

  const dateRangeInvalid =
    filters.createdFrom !== "" &&
    filters.createdTo !== "" &&
    filters.createdFrom > filters.createdTo;

  const usersQuery = useUsers({
    role: filters.role || undefined,
    status: filters.status || undefined,
    searchTerm: debouncedSearchTerm.trim() || undefined,
    createdFrom: toLocalDayIso(filters.createdFrom),
    createdTo: dateRangeInvalid
      ? undefined
      : toLocalDayIso(filters.createdTo, true),
    pageNumber: filters.pageNumber,
    pageSize: filters.pageSize,
  });
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const setUserStatus = useSetUserStatus();
  const resendActivation = useResendActivationEmail();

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
      const hasManualPassword =
        data.provisionMethod === "manual" && Boolean(data.password?.trim());
      await createUser.mutateAsync({
        fullName: data.fullName,
        email: data.email,
        password: hasManualPassword ? data.password : undefined,
        role: data.role,
        phone: data.phone || null,
      });
      closeCreate();
      setNotice({
        tone: "success",
        text: hasManualPassword
          ? "User created with active status."
          : `User created. Activation email queued for ${data.email} with a password setup link valid for 72 hours.`,
      });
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

  const handleResendActivation = async () => {
    if (!resendingUser) return;
    try {
      const result = await resendActivation.mutateAsync(resendingUser.id);
      setNotice(
        result.emailSent
          ? {
              tone: "success",
              text: `Activation email resent to ${resendingUser.email}. Valid for 72 hours.`,
            }
          : {
              tone: "warning",
              text: `New activation link created for ${resendingUser.email}, but the email could not be delivered. Check the mail server and try resending.`,
            },
      );
      setResendingUser(null);
    } catch (error) {
      setNotice({
        tone: "danger",
        text: getAdminApiErrorMessage(
          error,
          "Could not resend activation email.",
        ),
      });
    }
  };

  const columns: DataTableColumn<UserDto>[] = [
    {
      key: "id",
      label: "ID",
      width: "60px",
      render: (row) => (
        <span className="font-mono text-xs text-ink-subtle font-medium">
          #{row.id}
        </span>
      ),
    },
    {
      key: "fullName",
      label: "User",
      width: "26%",
      render: (row) => {
        const isCurrent = authUser?.id === row.id;
        return (
          <div className="grid gap-0.5 min-w-0 pr-2">
            <div className="flex items-center gap-1.5">
              <strong className="text-[13px] text-ink truncate font-semibold">
                {row.fullName}
              </strong>
              {isCurrent && (
                <span className="text-[10px] font-bold uppercase tracking-wider bg-brand-50 text-brand-700 px-1.5 py-0.5 rounded border border-brand-200 shrink-0">
                  You
                </span>
              )}
            </div>
            <small className="text-[11px] text-ink-muted truncate">
              {row.email}
            </small>
          </div>
        );
      },
    },
    {
      key: "role",
      label: "Role",
      width: "15%",
      align: "center",
      render: (row) => (
        <div className="flex justify-center">
          <UserRoleBadge role={row.role} />
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      width: "12%",
      align: "center",
      render: (row) => (
        <div className="flex justify-center">
          <UserStatusBadge status={row.status} />
        </div>
      ),
    },
    {
      key: "phone",
      label: "Phone",
      width: "13%",
      align: "center",
      render: (row) => (
        <span className="text-xs text-ink-muted font-mono whitespace-nowrap">
          {row.phone || <span className="text-ink-subtle">—</span>}
        </span>
      ),
    },
    {
      key: "createdAt",
      label: "Joined",
      width: "12%",
      align: "center",
      render: (row) => (
        <span className="text-xs text-ink-muted whitespace-nowrap">
          {formatDate(row.createdAt)}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      width: "96px",
      align: "center",
      render: (row) => {
        const isSelf = authUser?.id === row.id;
        const items: ActionMenuItem[] = [
          {
            label: "Edit user",
            icon: Pencil,
            onSelect: () => setEditingUser(row),
          },
          ...(row.status === "Pending"
            ? [
                {
                  label: "Resend activation",
                  icon: Mail,
                  onSelect: () => setResendingUser(row),
                },
              ]
            : []),
          ...(row.status === "Active"
            ? [
                {
                  label: "Deactivate user",
                  icon: UserX,
                  tone: "danger" as const,
                  disabled: isSelf,
                  title: isSelf
                    ? "You cannot change your own account status"
                    : undefined,
                  divider: true,
                  onSelect: () => setTarget(row),
                },
              ]
            : row.status === "Inactive"
              ? [
                  {
                    label: "Activate user",
                    icon: UserCheck,
                    disabled: isSelf,
                    title: isSelf
                      ? "You cannot change your own account status"
                      : undefined,
                    divider: true,
                    onSelect: () => setTarget(row),
                  },
                ]
              : []),
        ];

        return (
          <div className="flex justify-center">
            <ActionMenu
              label={`Actions for ${row.fullName}`}
              items={items}
              size="sm"
              triggerIcon={MenuIcon}
              triggerClassName="border-line bg-white text-ink-muted shadow-2xs hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
            />
          </div>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="ADMIN"
        title="User management"
        description="Create accounts, assign roles, and manage account status."
        actions={
          <div className="flex items-center gap-2.5">
            <Button
              variant="secondary"
              icon={FileSpreadsheet}
              onClick={() => navigate("/admin/users/import")}
            >
              Import students
            </Button>
            <Button icon={UserPlus} onClick={() => setShowCreate(true)}>
              Create user
            </Button>
          </div>
        }
      />
      <Section>
        <div className="mb-[18px] flex flex-wrap items-center gap-2.5 max-sm:[&>*]:w-full">
          <SearchField
            value={filters.searchTerm}
            onChange={(value) => changeFilter("searchTerm", value)}
            placeholder="Search by name or email…"
          />
          <RoleFilterDropdown
            value={filters.role}
            onChange={(role) => changeFilter("role", role)}
          />
          <StatusFilterDropdown
            value={filters.status}
            onChange={(status) => changeFilter("status", status)}
          />

          <div className="flex items-center gap-1.5 rounded-md border border-line bg-white px-2.5 h-[38px] text-xs shadow-2xs">
            <Calendar size={14} className="text-ink-subtle shrink-0" />
            <span className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
              From:
            </span>
            <input
              type="date"
              className="bg-transparent border-0 text-xs text-ink focus:outline-none p-0 cursor-pointer"
              aria-label="Filter by created from date"
              value={filters.createdFrom}
              max={filters.createdTo || undefined}
              onChange={(event) =>
                changeFilter("createdFrom", event.target.value)
              }
            />
          </div>

          <div className="flex items-center gap-1.5 rounded-md border border-line bg-white px-2.5 h-[38px] text-xs shadow-2xs">
            <Calendar size={14} className="text-ink-subtle shrink-0" />
            <span className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
              To:
            </span>
            <input
              type="date"
              className="bg-transparent border-0 text-xs text-ink focus:outline-none p-0 cursor-pointer"
              aria-label="Filter by created to date"
              value={filters.createdTo}
              min={filters.createdFrom || undefined}
              onChange={(event) =>
                changeFilter("createdTo", event.target.value)
              }
            />
          </div>

          {(filters.searchTerm ||
            filters.role ||
            filters.status ||
            filters.createdFrom ||
            filters.createdTo) && (
            <Button size="sm" variant="ghost" onClick={resetFilters}>
              Clear filters
            </Button>
          )}
        </div>
        {dateRangeInvalid ? (
          <p
            className="mb-3 text-xs font-medium text-[var(--red-700)]"
            role="alert"
          >
            End date must be on or after the start date. The end date filter is
            ignored until the range is valid.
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
              tableLayout="fixed"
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
      {isCreateOpen && (
        <UserFormModal
          isOpen
          isSubmitting={createUser.isPending}
          onClose={closeCreate}
          onSubmit={handleCreate}
        />
      )}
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
      <ConfirmDialog
        open={Boolean(resendingUser)}
        title="Resend activation email?"
        description={
          resendingUser
            ? `Resend the activation email to ${resendingUser.fullName} (${resendingUser.email})? The previous link will be invalidated and the new link expires in 72 hours.`
            : ""
        }
        confirmLabel="Resend email"
        tone="primary"
        busy={resendActivation.isPending}
        onCancel={() => setResendingUser(null)}
        onConfirm={handleResendActivation}
      />
      {notice ? (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Toast>
      ) : null}
    </>
  );
}
