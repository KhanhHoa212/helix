import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Save } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Field, PageHeader, Section, Toast } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { usersApi } from "@/features/admin/api/usersApi";
import { isValidPhoneNumber } from "@/features/admin/utils/phoneValidation";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";
import type { UserRole, UserStatus } from "@/features/auth/types";

const roles: UserRole[] = [
  "Admin",
  "Coordinator",
  "Mentor",
  "Student",
  "HopeSchoolRepresentative",
];
const statuses: UserStatus[] = ["Active", "Inactive", "Pending"];
interface UserForm {
  fullName: string;
  email: string;
  password: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
}
const blank: UserForm = {
  fullName: "",
  email: "",
  password: "",
  phone: "",
  role: "Student",
  status: "Active",
};

export default function CreateEditUserPage() {
  const { userId } = useParams();
  const userIdNumber = Number(userId);
  const editing = Boolean(userId);
  const navigate = useNavigate();
  const [form, setForm] = useState<UserForm>(blank);
  const [loading, setLoading] = useState(editing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!editing) return undefined;
    const controller = new AbortController();
    usersApi
      .get(userIdNumber, { signal: controller.signal })
      .then((user) =>
        setForm({
          ...blank,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone ?? "",
          role: user.role,
          status: user.status,
        }),
      )
      .catch((value: unknown) => {
        const apiError = normalizeApiError(value);
        if (apiError.code !== "CANCELLED") setError(apiError);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [editing, userIdNumber]);
  const set = <K extends keyof UserForm>(key: K, value: UserForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (form.phone && !isValidPhoneNumber(form.phone)) {
      setError(
        new ApiError({
          message: "Invalid phone number format.",
          fieldErrors: {
            Phone: [
              "Please enter a valid 10-digit Vietnamese phone number (e.g. 0901234567) or international format.",
            ],
          },
        }),
      );
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (editing) await usersApi.update(userIdNumber, form);
      else await usersApi.create(form);
      setNotice(editing ? "User updated." : "User created.");
    } catch (value) {
      setError(normalizeApiError(value));
    } finally {
      setBusy(false);
    }
  };
  if (loading) return <SkeletonState />;
  if (editing && error?.status === 404)
    return (
      <ErrorState error={error} onRetry={() => navigate("/admin/users")} />
    );
  return (
    <>
      <PageHeader
        eyebrow="ADMIN · USER"
        title={editing ? "Edit user" : "Create user"}
        description={
          editing
            ? "Update the account profile, role, and status."
            : "Create an account using the server-defined access policy."
        }
        actions={
          <Button
            variant="ghost"
            icon={ArrowLeft}
            onClick={() => navigate("/admin/users")}
          >
            Back to users
          </Button>
        }
      />
      <Section className="max-w-[980px]">
        <form
          className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1"
          onSubmit={submit}
        >
          <Field
            label="Full name"
            required
            error={error?.fieldErrors?.FullName?.[0]}
          >
            <input
              value={form.fullName}
              onChange={(event) => set("fullName", event.target.value)}
              required
            />
          </Field>
          {!editing ? (
            <>
              <Field
                label="Email"
                required
                error={error?.fieldErrors?.Email?.[0]}
              >
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) => set("email", event.target.value)}
                  required
                />
              </Field>
              <Field
                label="Initial password"
                required
                error={error?.fieldErrors?.Password?.[0]}
              >
                <input
                  type="password"
                  value={form.password}
                  onChange={(event) => set("password", event.target.value)}
                  autoComplete="new-password"
                  required
                />
              </Field>
            </>
          ) : null}
          <Field label="Role" required>
            <select
              value={form.role}
              onChange={(event) => set("role", event.target.value as UserRole)}
            >
              {roles.map((role) => (
                <option key={role}>{role}</option>
              ))}
            </select>
          </Field>
          <Field
            label="Phone"
            error={error?.fieldErrors?.Phone?.[0]}
          >
            <input
              placeholder="+84 90xxxxxxx (optional)"
              value={form.phone || ""}
              onChange={(event) => set("phone", event.target.value)}
            />
          </Field>
          {editing ? (
            <Field label="Status" required>
              <select
                value={form.status}
                onChange={(event) =>
                  set("status", event.target.value as UserStatus)
                }
              >
                {statuses.map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </Field>
          ) : null}
          <div className="col-span-full mt-5 flex items-center justify-end gap-[9px] max-md:col-auto">
            <Button
              variant="secondary"
              onClick={() => navigate("/admin/users")}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              icon={Save}
              disabled={
                busy ||
                !form.fullName.trim() ||
                (!editing && (!form.email.trim() || !form.password))
              }
            >
              {busy ? "Saving…" : "Save user"}
            </Button>
          </div>
        </form>
      </Section>
      {error ? (
        <Toast tone="danger" onClose={() => setError(null)}>
          {error.message}
        </Toast>
      ) : notice ? (
        <Toast onClose={() => setNotice(null)}>{notice}</Toast>
      ) : null}
    </>
  );
}
