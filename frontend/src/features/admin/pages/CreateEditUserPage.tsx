import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Save } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Field, PageHeader, Section, Toast } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { usersApi } from "@/features/admin/api/usersApi";
import { isValidPhoneNumber } from "@/features/admin/utils/phoneValidation";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";
import type { UserRole, UserStatus } from "@/features/auth/types";
import { RoleSelectDropdown } from "@/features/admin/components/RoleSelectDropdown";
import { StatusSelectDropdown } from "@/features/admin/components/StatusSelectDropdown";
import { useTranslation } from "@/shared/i18n";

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
  const { t } = useTranslation("admin");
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
          message: t("userModal.validation.phoneInvalidTitle"),
          fieldErrors: {
            Phone: [
              t("userModal.validation.phoneFormat"),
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
      setNotice(editing ? t("users.noticeUpdated") : t("users.noticeCreatedActive"));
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
        eyebrow={t("users.eyebrowUser")}
        title={editing ? t("users.editUser") : t("users.createUser")}
        description={
          editing
            ? t("userModal.editPageDesc")
            : t("userModal.createPageDesc")
        }
        actions={
          <Button
            variant="ghost"
            icon={ArrowLeft}
            onClick={() => navigate("/admin/users")}
          >
            {t("userModal.backToUsers")}
          </Button>
        }
      />
      <Section className="max-w-[980px]">
        <form
          className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1"
          onSubmit={submit}
        >
          <Field
            label={t("userModal.fullName")}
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
                label={t("userModal.email")}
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
                label={t("userModal.initialPassword")}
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
          <Field label={t("userModal.role")} required>
            <RoleSelectDropdown
              value={form.role}
              onChange={(role) => set("role", role)}
            />
          </Field>
          <Field
            label={t("userModal.phone")}
            error={error?.fieldErrors?.Phone?.[0]}
          >
            <input
              placeholder={`+84 90xxxxxxx (${t("userModal.optional").toLowerCase()})`}
              value={form.phone || ""}
              onChange={(event) => set("phone", event.target.value)}
            />
          </Field>
          {editing ? (
            <Field label={t("userModal.status")} required>
              <StatusSelectDropdown
                value={form.status}
                onChange={(status) => set("status", status)}
              />
            </Field>
          ) : null}
          <div className="col-span-full mt-5 flex items-center justify-end gap-[9px] max-md:col-auto">
            <Button
              variant="secondary"
              onClick={() => navigate("/admin/users")}
            >
              {t("userModal.cancel")}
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
              {busy ? t("userModal.saving") : t("userModal.saveUser")}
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
