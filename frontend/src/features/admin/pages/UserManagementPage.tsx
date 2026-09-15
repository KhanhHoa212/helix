import { useState } from "react";
import { Pencil, UserPlus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  DataTable,
  PageHeader,
  SearchField,
  Section,
  StatusBadge,
  Toast,
  filterControlClassName,
  type DataTableColumn,
} from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { usersApi } from "@/features/admin/api/usersApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { User, UserListParams } from "@/features/admin/types";
import type { UserRole, UserStatus } from "@/features/auth/types";
import type { FeedbackMessage } from "@/shared/types/api";

const roles: UserRole[] = [
  "Admin",
  "Coordinator",
  "Mentor",
  "Student",
  "HopeSchoolRepresentative",
];
const statuses: UserStatus[] = ["Active", "Inactive", "Pending"];

export default function UserManagementPage() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState<
    UserListParams & {
      searchTerm: string;
      role: UserRole | "";
      status: UserStatus | "";
    }
  >({
    searchTerm: "",
    role: "",
    status: "",
    pageNumber: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const [target, setTarget] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<FeedbackMessage | null>(null);
  const resource = useApiResource(
    (signal) => usersApi.list(filters, { signal }),
    [
      filters.searchTerm,
      filters.role,
      filters.status,
      filters.pageNumber,
      filters.pageSize,
    ],
  );
  const changeFilter = <K extends keyof typeof filters>(
    key: K,
    value: (typeof filters)[K],
  ) => setFilters((current) => ({ ...current, [key]: value, pageNumber: 1 }));
  const changeStatus = async () => {
    if (!target || busy) return;
    setBusy(true);
    try {
      await usersApi.setStatus(
        target.id,
        target.status === "Active" ? "Inactive" : "Active",
      );
      setNotice({ tone: "success", text: "User status updated." });
      setTarget(null);
      resource.reload();
    } catch (error) {
      setNotice({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const columns: DataTableColumn<User>[] = [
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
    { key: "role", label: "Role", render: (row) => row.role || "Unknown" },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status || "Unknown"} />,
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
            onClick={() => navigate(`/admin/users/${row.id}/edit`)}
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
          <Button icon={UserPlus} onClick={() => navigate("/admin/users/new")}>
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
            {roles.map((role) => (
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
            {statuses.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </div>
        {resource.loading ? (
          <SkeletonState />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={pageItems(resource.data)}
              emptyTitle="No users found"
              emptyText="Try changing the current filters."
            />
            <Pagination
              page={filters.pageNumber}
              totalPages={pageCount(resource.data)}
              totalCount={resource.data?.totalCount}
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
      <ConfirmDialog
        open={Boolean(target)}
        title={`${target?.status === "Active" ? "Deactivate" : "Activate"} user?`}
        description="The account access status will change immediately."
        confirmLabel={
          target?.status === "Active" ? "Deactivate user" : "Activate user"
        }
        busy={busy}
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
