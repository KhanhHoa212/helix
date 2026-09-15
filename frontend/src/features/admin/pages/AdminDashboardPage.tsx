import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, UserPlus } from "lucide-react";
import { Button, MetricStrip, PageHeader, Section } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { usersApi } from "@/features/admin/api/usersApi";
import { useApiResource } from "@/shared/hooks/useApiResource";
import type { UserRole } from "@/features/auth/types";

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const resource = useApiResource(async (signal) => {
    const [all, admins, coordinators, mentors, students] = await Promise.all(
      (["", "Admin", "Coordinator", "Mentor", "Student"] as const).map((role) =>
        usersApi.list(
          {
            role: (role || undefined) as UserRole | undefined,
            pageNumber: 1,
            pageSize: 1,
          },
          { signal },
        ),
      ),
    );
    return {
      total: all.totalCount ?? all.items?.length ?? 0,
      admins: admins.totalCount ?? 0,
      coordinators: coordinators.totalCount ?? 0,
      mentors: mentors.totalCount ?? 0,
      students: students.totalCount ?? 0,
    };
  }, []);
  return (
    <>
      <PageHeader
        eyebrow="ADMIN WORKSPACE"
        title="System overview"
        description="Account metrics are calculated from current server data."
        actions={
          <Button icon={UserPlus} onClick={() => navigate("/admin/users/new")}>
            Create user
          </Button>
        }
      />
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : resource.data ? (
        <>
          <MetricStrip
            items={[
              { label: "All users", value: resource.data.total },
              { label: "Students", value: resource.data.students },
              { label: "Mentors", value: resource.data.mentors },
              { label: "Coordinators", value: resource.data.coordinators },
              { label: "Administrators", value: resource.data.admins },
            ]}
          />
          <Section
            title="Account administration"
            description="Review user access and role assignments."
          >
            <Button icon={ArrowRight} onClick={() => navigate("/admin/users")}>
              Open user management
            </Button>
          </Section>
        </>
      ) : null}
    </>
  );
}
