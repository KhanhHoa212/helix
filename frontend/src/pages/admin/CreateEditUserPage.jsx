import React, { useEffect, useState } from "react";
import { ArrowLeft, Save } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Button,
  Field,
  InlineNotice,
  PageHeader,
  Section,
  Toast,
} from "../../components/UI";
import { ErrorState, SkeletonState } from "../../components/AsyncStates";
import { usersApi } from "../../features/admin/api/usersApi";
import { normalizeApiError } from "../../shared/api/apiError";

const roles = [
  "Admin",
  "Coordinator",
  "Mentor",
  "Student",
  "HopeSchoolRepresentative",
];
const statuses = ["Active", "Inactive", "Pending"];
const blank = {
  fullName: "",
  email: "",
  password: "",
  phone: "",
  role: "Student",
  status: "Active",
};

export default function CreateEditUserPage() {
  const { userId } = useParams();
  const editing = Boolean(userId);
  const navigate = useNavigate();
  const [form, setForm] = useState(blank);
  const [loading, setLoading] = useState(editing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  useEffect(() => {
    if (!editing) return undefined;
    const controller = new AbortController();
    usersApi
      .get(userId, { signal: controller.signal })
      .then((user) => setForm({ ...blank, ...user, password: "" }))
      .catch((value) => {
        if (value.code !== "CANCELLED") setError(normalizeApiError(value));
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [editing, userId]);
  const set = (key, value) =>
    setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (editing) await usersApi.update(userId, form);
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
      <Section className="form-section">
        <form className="form-grid" onSubmit={submit}>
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
              onChange={(event) => set("role", event.target.value)}
            >
              {roles.map((role) => (
                <option key={role}>{role}</option>
              ))}
            </select>
          </Field>
          <Field label="Phone">
            <input
              value={form.phone || ""}
              onChange={(event) => set("phone", event.target.value)}
            />
          </Field>
          {editing ? (
            <Field label="Status" required>
              <select
                value={form.status}
                onChange={(event) => set("status", event.target.value)}
              >
                {statuses.map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </Field>
          ) : null}
          {error ? (
            <div className="form-grid__full">
              <InlineNotice tone="danger" title="Unable to save">
                {error.message}
              </InlineNotice>
            </div>
          ) : null}
          <div className="form-actions form-grid__full">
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
      {notice ? <Toast>{notice}</Toast> : null}
    </>
  );
}
