import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { Button, ConfirmDialog, Field } from "@/components/ui";
import { accountApi, accountKeys } from "@/features/account/api/accountApi";
import type { AccountProfile } from "@/features/account/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { useTranslation } from "@/shared/i18n";
import { toast } from "@/shared/utils/toast";
import { cn } from "@/shared/utils/cn";

const MIN_PASSWORD_LENGTH = 8;

interface PasswordErrors {
  currentPassword?: string;
  newPassword?: string;
  confirmPassword?: string;
  form?: string;
}

function GoogleLogo({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}

export function SecuritySection({ profile }: { profile: AccountProfile }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const isFirstPassword = !profile.hasPassword;
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const savePassword = useMutation({
    mutationFn: () =>
      isFirstPassword
        ? accountApi.setPassword(newPassword)
        : accountApi.changePassword({ currentPassword, newPassword }),
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setErrors({});
      toast.success(
        isFirstPassword
          ? t("account:security.set")
          : t("account:security.changed"),
      );
      void queryClient.invalidateQueries({
        queryKey: accountKeys.me(profile.id),
      });
    },
    onError: (error) => {
      const apiError = normalizeApiError(error);
      const message = getErrorMessage(apiError);
      if (apiError.fieldErrors.CurrentPassword?.length)
        setErrors({ currentPassword: message });
      else if (apiError.fieldErrors.NewPassword?.length)
        setErrors({ newPassword: message });
      else setErrors({ form: message });
    },
  });

  const signOutOthers = useMutation({
    mutationFn: () => accountApi.signOutOtherDevices(),
    onSuccess: ({ otherSessionsEnded }) => {
      setConfirmSignOut(false);
      toast.success(
        otherSessionsEnded > 0
          ? t("account:sessions.done", { count: otherSessionsEnded })
          : t("account:sessions.noneOther"),
      );
    },
    onError: (error) => {
      setConfirmSignOut(false);
      toast.error(getErrorMessage(normalizeApiError(error)));
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: PasswordErrors = {};
    if (!isFirstPassword && !currentPassword)
      next.currentPassword = t("account:security.currentRequired");
    if (newPassword.length < MIN_PASSWORD_LENGTH)
      next.newPassword = t("account:security.tooShort");
    if (confirmPassword !== newPassword)
      next.confirmPassword = t("account:security.mismatch");
    setErrors(next);
    if (Object.keys(next).length === 0) savePassword.mutate();
  };

  return (
    <div className="space-y-6">
      {/* 1. Authentication Methods Card */}
      <section className="rounded-2xl border border-line bg-white p-6 shadow-xs sm:p-7">
        <div className="border-b border-line pb-4">
          <h2 className="m-0 flex items-center gap-2 text-base font-bold text-ink sm:text-lg">
            <ShieldCheck className="h-5 w-5 text-brand-600" />
            {t("account:security.title")}
          </h2>
          <p className="mb-0 mt-1 text-xs text-ink-muted">
            {t("account:security.description")}
          </p>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {/* Google SSO Card */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 p-4">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-line bg-white shadow-2xs">
                <GoogleLogo className="h-5 w-5" />
              </div>
              <div>
                <strong className="block text-xs font-bold text-ink">
                  {t("account:security.google")}
                </strong>
                <span className="text-[11px] text-ink-muted">
                  Google Workspace SSO
                </span>
              </div>
            </div>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
                profile.isGoogleLinked
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-slate-100 text-slate-600",
              )}
            >
              {profile.isGoogleLinked ? (
                <CheckCircle2 size={12} className="text-emerald-600" />
              ) : null}
              {profile.isGoogleLinked
                ? t("account:security.googleLinked")
                : t("account:security.googleNotLinked")}
            </span>
          </div>

          {/* Password Card */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 p-4">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-brand-200 bg-brand-50 text-brand-700 shadow-2xs">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <strong className="block text-xs font-bold text-ink">
                  {t("account:security.password")}
                </strong>
                <span className="text-[11px] text-ink-muted">
                  {profile.hasPassword
                    ? t("account:security.passwordSet")
                    : t("account:security.passwordNotSet")}
                </span>
              </div>
            </div>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
                profile.hasPassword
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-amber-200 bg-amber-50 text-amber-700",
              )}
            >
              {profile.hasPassword ? (
                <CheckCircle2 size={12} className="text-emerald-600" />
              ) : null}
              {profile.hasPassword
                ? t("account:security.passwordSet")
                : t("account:security.passwordNotSet")}
            </span>
          </div>
        </div>
      </section>

      {/* 2. Password Change / Setup Card */}
      <section className="rounded-2xl border border-line bg-white p-6 shadow-xs sm:p-7">
        <div className="border-b border-line pb-4">
          <h2 className="m-0 text-base font-bold text-ink sm:text-lg">
            {isFirstPassword
              ? t("account:security.setTitle")
              : t("account:security.changeTitle")}
          </h2>
          <p className="mb-0 mt-1 text-xs text-ink-muted">
            {isFirstPassword
              ? t("account:security.setDescription")
              : t("account:security.afterChange")}
          </p>
        </div>

        <form
          className="mt-6 grid max-w-2xl content-start gap-4"
          onSubmit={submit}
          noValidate
        >
          {/* Hidden email for password managers */}
          <input
            type="email"
            value={profile.email}
            autoComplete="username"
            readOnly
            hidden
          />

          {!isFirstPassword ? (
            <Field
              label={t("account:security.currentPassword")}
              required
              error={errors.currentPassword}
            >
              <div className="relative flex items-center">
                <input
                  type={showCurrentPassword ? "text" : "password"}
                  value={currentPassword}
                  autoComplete="current-password"
                  maxLength={100}
                  disabled={savePassword.isPending}
                  className="pr-10"
                  onChange={(event) => setCurrentPassword(event.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword((prev) => !prev)}
                  className="absolute right-3 cursor-pointer text-slate-400 transition-colors hover:text-ink focus-visible:outline-none"
                  tabIndex={-1}
                  aria-label={
                    showCurrentPassword
                      ? t("auth:hidePassword")
                      : t("auth:showPassword")
                  }
                >
                  {showCurrentPassword ? (
                    <EyeOff size={16} />
                  ) : (
                    <Eye size={16} />
                  )}
                </button>
              </div>
            </Field>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t("account:security.newPassword")}
              required
              error={errors.newPassword}
              hint={t("account:security.passwordHint")}
            >
              <div className="relative flex items-center">
                <input
                  type={showNewPassword ? "text" : "password"}
                  value={newPassword}
                  autoComplete="new-password"
                  maxLength={100}
                  disabled={savePassword.isPending}
                  className="pr-10"
                  onChange={(event) => setNewPassword(event.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  className="absolute right-3 cursor-pointer text-slate-400 transition-colors hover:text-ink focus-visible:outline-none"
                  tabIndex={-1}
                  aria-label={
                    showNewPassword
                      ? t("auth:hidePassword")
                      : t("auth:showPassword")
                  }
                >
                  {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </Field>

            <Field
              label={t("account:security.confirmPassword")}
              required
              error={errors.confirmPassword}
            >
              <div className="relative flex items-center">
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                  autoComplete="new-password"
                  maxLength={100}
                  disabled={savePassword.isPending}
                  className="pr-10"
                  onChange={(event) => setConfirmPassword(event.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute right-3 cursor-pointer text-slate-400 transition-colors hover:text-ink focus-visible:outline-none"
                  tabIndex={-1}
                  aria-label={
                    showConfirmPassword
                      ? t("auth:hidePassword")
                      : t("auth:showPassword")
                  }
                >
                  {showConfirmPassword ? (
                    <EyeOff size={16} />
                  ) : (
                    <Eye size={16} />
                  )}
                </button>
              </div>
            </Field>
          </div>

          {errors.form ? (
            <p className="m-0 text-xs text-[var(--red-700)]" role="alert">
              {errors.form}
            </p>
          ) : null}

          <div className="pt-2">
            <Button
              type="submit"
              icon={KeyRound}
              isLoading={savePassword.isPending}
            >
              {isFirstPassword
                ? t("account:security.submitSet")
                : t("account:security.submitChange")}
            </Button>
          </div>
        </form>
      </section>

      {/* 3. Active Sessions Management Card */}
      <section className="rounded-2xl border border-line bg-white p-6 shadow-xs sm:p-7">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3.5">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 text-ink-muted">
              <Laptop size={20} />
            </div>
            <div>
              <h2 className="m-0 text-sm font-bold text-ink sm:text-base">
                {t("account:sessions.title")}
              </h2>
              <p className="m-0 mt-1 max-w-xl text-xs leading-relaxed text-ink-muted">
                {t("account:sessions.description")}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            icon={LogOut}
            isLoading={signOutOthers.isPending}
            onClick={() => setConfirmSignOut(true)}
            className="shrink-0"
          >
            {t("account:sessions.signOutOthers")}
          </Button>
        </div>
      </section>

      <ConfirmDialog
        isOpen={confirmSignOut}
        title={t("account:sessions.confirmTitle")}
        description={t("account:sessions.confirm")}
        confirmLabel={t("account:sessions.signOutOthers")}
        isPending={signOutOthers.isPending}
        onConfirm={() => signOutOthers.mutate()}
        onClose={() => setConfirmSignOut(false)}
      />
    </div>
  );
}
