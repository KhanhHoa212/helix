import { useId, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useOneTimeLinkToken } from "@/features/auth/hooks/useOneTimeLinkToken";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
} from "lucide-react";
import LoginShell from "@/features/auth/components/LoginShell";
import { DolphinSpinner } from "@/components/common/DolphinMascot";
import { Button, Field, InlineNotice } from "@/components/ui";
import { authApi } from "@/features/auth/api/authApi";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";

export default function ResetPasswordPage() {
  const { t } = useTranslation();
  // Read once, then removed from the URL (history, Referer).
  const token = useOneTimeLinkToken();
  const navigate = useNavigate();
  const passwordId = useId();
  const confirmId = useId();
  const passwordRef = useRef<HTMLInputElement>(null);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    setError(null);

    if (!token) {
      setError(
        new ApiError({
          message:
            "Reset token is missing. Please click the link received in your email.",
          code: "RESET_TOKEN_MISSING",
        }),
      );
      return;
    }

    if (password.length < 8) {
      setError(
        new ApiError({
          message: "Password must be at least 8 characters long.",
          code: "PASSWORD_TOO_SHORT",
        }),
      );
      return;
    }

    if (password !== confirmPassword) {
      setError(
        new ApiError({
          message: "Passwords do not match.",
          code: "PASSWORD_MISMATCH",
        }),
      );
      return;
    }

    setLoading(true);

    try {
      await authApi.resetPassword(token, password);
      setSuccess(true);
    } catch (err) {
      const normalized = normalizeApiError(
        err,
        "Failed to reset password. The link may have expired or is invalid.",
      );
      setError(normalized);
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <LoginShell
        busy={false}
        title={t("auth:invalidReset")}
        closeTo="/login"
        closeLabel={t("auth:backSignIn")}
      >
        <div className="mb-5">
          <h1 className="m-0 text-[28px] font-semibold leading-tight tracking-[-0.025em] text-ink max-sm:text-[26px]">
            {t("auth:invalidReset")}
          </h1>
        </div>
        <div className="space-y-4">
          <InlineNotice tone="danger" title={t("auth:missingToken")}>
            {t("auth:invalidResetDescription")}
          </InlineNotice>
          <Button
            variant="primary"
            onClick={() => navigate("/forgot-password")}
            className="min-h-12 w-full rounded-xl md:min-h-12"
          >
            {t("auth:requestNew")}
          </Button>
          <div className="text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted underline-offset-4 hover:text-ink hover:underline"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              {t("auth:backSignIn")}
            </Link>
          </div>
        </div>
      </LoginShell>
    );
  }

  if (success) {
    return (
      <LoginShell
        busy={false}
        title={t("auth:resetComplete")}
        closeTo="/login"
        closeLabel={t("auth:backSignIn")}
      >
        <div className="space-y-5 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 size={30} aria-hidden="true" />
          </div>
          <div>
            <h1 className="m-0 text-[26px] font-semibold leading-tight tracking-[-0.025em] text-ink">
              {t("auth:resetComplete")}
            </h1>
            <p className="mb-0 mt-2 text-sm leading-6 text-ink-muted">
              {t("auth:resetCompleteDescription")}
            </p>
          </div>
          <Button
            variant="primary"
            className="min-h-12 w-full rounded-xl md:min-h-12"
            onClick={() => navigate("/login")}
          >
            {t("auth:signInNew")}
          </Button>
        </div>
      </LoginShell>
    );
  }

  return (
    <LoginShell
      busy={loading}
      initialFocusRef={passwordRef}
      title={t("auth:createPassword")}
      closeTo="/login"
      closeLabel={t("auth:backSignIn")}
    >
      <div className="mb-6">
        <h1 className="m-0 text-[28px] font-semibold leading-tight tracking-[-0.025em] text-ink max-sm:text-[26px]">
          {t("auth:createPassword")}
        </h1>
        <p className="mb-0 mt-2 text-sm leading-6 text-ink-muted">
          {t("auth:newPasswordRule")}
        </p>
      </div>

      <form noValidate onSubmit={handleSubmit} aria-busy={loading}>
        <div className="grid gap-4">
          <Field
            label={
              <label htmlFor={passwordId} className="cursor-pointer">
                {t("auth:newPassword")}
              </label>
            }
            required
            className="gap-3 [&>span:first-child]:text-sm [&>span:first-child]:font-medium [&>span:first-child]:leading-5"
          >
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3.5 [&>svg]:text-ink-subtle">
              <LockKeyhole size={17} aria-hidden="true" />
              <input
                ref={passwordRef}
                id={passwordId}
                className="h-12 w-full rounded-xl pl-10 pr-12 text-base transition-colors focus:ring-2 md:text-sm"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={t("auth:atLeastEight")}
                autoComplete="new-password"
                required
                minLength={8}
                readOnly={loading}
              />
              <button
                className="absolute inset-y-0 right-1 my-auto grid size-10 place-items-center rounded-lg border-0 bg-transparent text-ink-subtle transition-colors hover:bg-brand-50 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={
                  showPassword ? t("auth:hidePassword") : t("auth:showPassword")
                }
                aria-pressed={showPassword}
              >
                {showPassword ? (
                  <EyeOff size={18} aria-hidden="true" />
                ) : (
                  <Eye size={18} aria-hidden="true" />
                )}
              </button>
            </div>
          </Field>

          <Field
            label={
              <label htmlFor={confirmId} className="cursor-pointer">
                {t("auth:confirmNew")}
              </label>
            }
            required
            className="gap-3 [&>span:first-child]:text-sm [&>span:first-child]:font-medium [&>span:first-child]:leading-5"
          >
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3.5 [&>svg]:text-ink-subtle">
              <LockKeyhole size={17} aria-hidden="true" />
              <input
                id={confirmId}
                className="h-12 w-full rounded-xl pl-10 pr-12 text-base transition-colors focus:ring-2 md:text-sm"
                type={showConfirmPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={t("auth:repeatNew")}
                autoComplete="new-password"
                required
                minLength={8}
                readOnly={loading}
              />
              <button
                className="absolute inset-y-0 right-1 my-auto grid size-10 place-items-center rounded-lg border-0 bg-transparent text-ink-subtle transition-colors hover:bg-brand-50 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                aria-label={
                  showConfirmPassword
                    ? t("auth:hidePassword")
                    : t("auth:showPassword")
                }
                aria-pressed={showConfirmPassword}
              >
                {showConfirmPassword ? (
                  <EyeOff size={18} aria-hidden="true" />
                ) : (
                  <Eye size={18} aria-hidden="true" />
                )}
              </button>
            </div>
          </Field>
        </div>

        {error ? (
          <div className="mt-3.5 space-y-2">
            <div
              className="flex items-center gap-2.5 rounded-xl border border-red-200/90 bg-red-50/80 px-3.5 py-2.5 text-[13px] text-red-700 shadow-xs"
              role="alert"
            >
              <AlertCircle
                size={16}
                className="shrink-0 text-red-500"
                aria-hidden="true"
              />
              <span className="flex-1 font-medium leading-snug">
                {getErrorMessage(error)}
              </span>
            </div>
            {error.message.toLowerCase().includes("expired") && (
              <div className="text-center">
                <Link
                  to="/forgot-password"
                  className="text-sm font-medium text-brand-700 underline-offset-4 hover:underline"
                >
                  {t("auth:requestResetLink")}
                </Link>
              </div>
            )}
          </div>
        ) : null}

        <Button
          type="submit"
          className="mt-5 min-h-12 w-full rounded-xl aria-disabled:cursor-wait md:min-h-12"
          disabled={!password || !confirmPassword}
          aria-disabled={loading || undefined}
          aria-busy={loading || undefined}
          leadingIcon={loading ? <DolphinSpinner size={18} /> : undefined}
        >
          {loading ? t("auth:resetting") : t("auth:resetAction")}
        </Button>

        <div className="mt-4 text-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted underline-offset-4 hover:text-ink hover:underline"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            {t("auth:cancelSignIn")}
          </Link>
        </div>
      </form>
    </LoginShell>
  );
}
