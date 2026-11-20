import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  FileSpreadsheet,
  Link2Off,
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
import { DateRangePicker } from "@/features/admin/components/DateRangePicker";
import {
  getAdminApiErrorMessage,
  useCreateUser,
  useResendActivationEmail,
  useSetUserStatus,
  useUnlinkGoogleAccount,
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
import { useTranslation } from "@/shared/i18n";

function toVietnamDayBoundaryUtc(
  date: string,
  endOfDay = false,
): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return undefined;

  const [, year, month, day] = match;
  const parsed = new Date(Number(year), Number(month) - 1, Number(day));
  if (
    parsed.getFullYear() !== Number(year) ||
    parsed.getMonth() !== Number(month) - 1 ||
    parsed.getDate() !== Number(day)
  ) {
    return undefined;
  }

  // Calendar dates are Vietnam-local, but PostgreSQL timestamptz parameters
  // must be sent as UTC DateTimeOffset values by Npgsql.
  const localTime = endOfDay ? "23:59:59" : "00:00:00";
  const utcBoundary = new Date(`${date}T${localTime}+07:00`).toISOString();

  // PostgreSQL stores microseconds; use its final representable instant for
  // the inclusive end-of-day filter.
  return endOfDay
    ? utcBoundary.replace(".000Z", ".999999Z")
    : utcBoundary;
}

export default function UserManagementPage() {
  const navigate = useNavigate();
  const { t } = useTranslation("admin");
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
  const [unlinkingUser, setUnlinkingUser] = useState<UserDto | null>(null);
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
    createdFrom: toVietnamDayBoundaryUtc(filters.createdFrom),
    createdTo: dateRangeInvalid
      ? undefined
      : toVietnamDayBoundaryUtc(filters.createdTo, true),
    pageNumber: filters.pageNumber,
    pageSize: filters.pageSize,
  });
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const setUserStatus = useSetUserStatus();
  const resendActivation = useResendActivationEmail();
  const unlinkGoogle = useUnlinkGoogleAccount();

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
          ? t("users.noticeCreatedActive")
          : t("users.noticeCreatedQueued", { email: data.email }),
      });
    } catch (error) {
      setNotice({
        tone: "danger",
        text: getAdminApiErrorMessage(error, t("users.noticeCreateFailed")),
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
      setNotice({ tone: "success", text: t("users.noticeUpdated") });
    } catch (error) {
      setNotice({
        tone: "danger",
        text: getAdminApiErrorMessage(error, t("users.noticeUpdateFailed")),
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
      setNotice({ tone: "success", text: t("users.noticeStatusUpdated") });
      setTarget(null);
    } catch (error) {
      setNotice({
        tone: "danger",
        text: getAdminApiErrorMessage(error, t("users.noticeStatusUpdateFailed")),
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
              text: t("users.noticeResentSuccess", { email: resendingUser.email }),
            }
          : {
              tone: "warning",
              text: t("users.noticeResentUndelivered", { email: resendingUser.email }),
            },
      );
      setResendingUser(null);
    } catch (error) {
      setNotice({
        tone: "danger",
        text: getAdminApiErrorMessage(error, t("users.noticeResendFailed")),
      });
    }
  };

  const handleUnlinkGoogle = async () => {
    if (!unlinkingUser) return;
    try {
      await unlinkGoogle.mutateAsync(unlinkingUser.id);
      setNotice({
        tone: "success",
        text: t("users.noticeGoogleUnlinked", { email: unlinkingUser.email }),
      });
      setUnlinkingUser(null);
    } catch (error) {
      setNotice({
        tone: "danger",
        text: getAdminApiErrorMessage(error, t("users.noticeGoogleUnlinkFailed")),
      });
    }
  };

  const columns: DataTableColumn<UserDto>[] = [
    {
      key: "id",
      label: t("users.columnId"),
      width: "60px",
      render: (row) => (
        <span className="font-mono text-xs text-ink-subtle font-medium">
          #{row.id}
        </span>
      ),
    },
    {
      key: "fullName",
      label: t("users.columnUser"),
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
                  {t("users.youTag")}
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
      label: t("users.columnRole"),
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
      label: t("users.columnStatus"),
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
      label: t("users.columnPhone"),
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
      label: t("users.columnJoined"),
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
      label: t("users.columnActions"),
      width: "96px",
      align: "center",
      render: (row) => {
        const isSelf = authUser?.id === row.id;
        const items: ActionMenuItem[] = [
          {
            label: t("users.editUser"),
            icon: Pencil,
            onSelect: () => setEditingUser(row),
          },
          ...(row.status === "Pending"
            ? [
                {
                  label: t("users.resendActivation"),
                  icon: Mail,
                  onSelect: () => setResendingUser(row),
                },
              ]
            : []),
          ...(row.googleLinked
            ? [
                {
                  label: t("users.unlinkGoogle"),
                  icon: Link2Off,
                  onSelect: () => setUnlinkingUser(row),
                },
              ]
            : []),
          ...(row.status === "Active"
            ? [
                {
                  label: t("users.deactivateUser"),
                  icon: UserX,
                  tone: "danger" as const,
                  disabled: isSelf,
                  title: isSelf
                    ? t("users.selfStatusDisabled")
                    : undefined,
                  divider: true,
                  onSelect: () => setTarget(row),
                },
              ]
            : row.status === "Inactive"
              ? [
                  {
                    label: t("users.activateUser"),
                    icon: UserCheck,
                    disabled: isSelf,
                    title: isSelf
                      ? t("users.selfStatusDisabled")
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
              label={t("users.actionsFor", { name: row.fullName })}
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
        eyebrow={t("users.eyebrow")}
        title={t("users.title")}
        description={t("users.description")}
        actions={
          <div className="flex items-center gap-2.5">
            <Button
              variant="secondary"
              icon={FileSpreadsheet}
              onClick={() => navigate("/admin/users/import")}
            >
              {t("users.importStudents")}
            </Button>
            <Button icon={UserPlus} onClick={() => setShowCreate(true)}>
              {t("users.createUser")}
            </Button>
          </div>
        }
      />
      <Section>
        <div className="mb-[18px] flex flex-wrap items-center gap-2.5 max-sm:[&>*]:w-full">
          <SearchField
            value={filters.searchTerm}
            onChange={(value) => changeFilter("searchTerm", value)}
            placeholder={t("users.searchPlaceholder")}
          />
          <RoleFilterDropdown
            value={filters.role}
            onChange={(role) => changeFilter("role", role)}
          />
          <StatusFilterDropdown
            value={filters.status}
            onChange={(status) => changeFilter("status", status)}
          />

          <DateRangePicker
            from={filters.createdFrom}
            to={filters.createdTo}
            onChange={({ from, to }) =>
              setFilters((current) => ({
                ...current,
                createdFrom: from,
                createdTo: to,
                pageNumber: 1,
              }))
            }
          />

          {(filters.searchTerm ||
            filters.role ||
            filters.status ||
            filters.createdFrom ||
            filters.createdTo) && (
            <Button size="sm" variant="ghost" onClick={resetFilters}>
              {t("users.clearFilters")}
            </Button>
          )}
        </div>
        {dateRangeInvalid ? (
          <p
            className="mb-3 text-xs font-medium text-[var(--red-700)]"
            role="alert"
          >
            {t("users.dateRangeInvalid")}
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
              emptyTitle={t("users.emptyTitle")}
              emptyText={t("users.emptyText")}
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
        title={target?.status === "Active" ? t("users.deactivateConfirmTitle") : t("users.activateConfirmTitle")}
        description={t("users.statusChangeConfirmDesc")}
        confirmLabel={
          target?.status === "Active" ? t("users.deactivateUser") : t("users.activateUser")
        }
        busy={setUserStatus.isPending}
        onCancel={() => setTarget(null)}
        onConfirm={changeStatus}
      />
      <ConfirmDialog
        open={Boolean(resendingUser)}
        title={t("users.resendConfirmTitle")}
        description={
          resendingUser
            ? t("users.resendConfirmDesc", {
                name: resendingUser.fullName,
                email: resendingUser.email,
              })
            : ""
        }
        confirmLabel={t("users.resendConfirmAction")}
        tone="primary"
        busy={resendActivation.isPending}
        onCancel={() => setResendingUser(null)}
        onConfirm={handleResendActivation}
      />
      <ConfirmDialog
        open={Boolean(unlinkingUser)}
        title={t("users.unlinkGoogleConfirmTitle")}
        description={
          unlinkingUser
            ? t("users.unlinkGoogleConfirmDesc", {
                name: unlinkingUser.fullName,
                email: unlinkingUser.email,
              })
            : ""
        }
        confirmLabel={t("users.unlinkGoogleConfirmAction")}
        tone="danger"
        busy={unlinkGoogle.isPending}
        onCancel={() => setUnlinkingUser(null)}
        onConfirm={handleUnlinkGoogle}
      />
      {notice ? (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Toast>
      ) : null}
    </>
  );
}
