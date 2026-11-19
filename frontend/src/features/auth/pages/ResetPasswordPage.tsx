import { useTranslation } from "@/shared/i18n";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useOneTimeLinkToken } from "@/features/auth/hooks/useOneTimeLinkToken";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import AuthLayout from "@/layouts/AuthLayout";
import { Button, Field, InlineNotice } from "@/components/ui";
import { authApi } from "@/features/auth/api/authApi";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";

export default function ResetPasswordPage() {
  const { t } = useTranslation();
  // Read once, then removed from the URL (history, Referer).
  const token = useOneTimeLinkToken();
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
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
      <AuthLayout centered>
        <div className="w-full">
          <div className="mb-6">
            <span className="mb-3 inline-flex items-center gap-2 text-[10px] font-extrabold tracking-[0.12em] text-accent-700">
              <ShieldCheck size={13} />
              {t("auth:resetHeading")}
            </span>
            <h2 className="mb-2 text-[34px] font-extrabold tracking-[-0.04em] text-ink">
              {t("auth:invalidReset")}
            </h2>
          </div>
          <div className="space-y-4">
            <InlineNotice tone="danger" title={t("auth:missingToken")}>
              {t("auth:invalidResetDescription")}
            </InlineNotice>
            <div className="pt-2 flex flex-col gap-2">
              <Button
                variant="primary"
                onClick={() => navigate("/forgot-password")}
                className="w-full"
              >
                {t("auth:requestNew")}
              </Button>
              <div className="text-center pt-2">
                <Link
                  to="/login"
                  className="text-xs font-bold text-accent-700 hover:underline"
                >
                  {t("auth:backSignIn")}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </AuthLayout>
    );
  }

  if (success) {
    return (
      <AuthLayout centered>
        <div className="w-full space-y-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 size={36} />
          </div>

          <div>
            <h2 className="mb-2 text-[30px] font-extrabold tracking-[-0.03em] text-ink">
              {t("auth:resetComplete")}
            </h2>
            <p className="m-0 text-sm text-ink-muted leading-relaxed">
              {t("auth:resetCompleteDescription")}
            </p>
          </div>

          <Button
            variant="primary"
            className="w-full"
            icon={ArrowRight}
            onClick={() => navigate("/login")}
          >
            {t("auth:signInNew")}
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout centered>
      <div className="w-full">
        <div className="mb-7">
          <span className="mb-3 inline-flex items-center gap-2 text-[10px] font-extrabold tracking-[0.12em] text-accent-700">
            <ShieldCheck size={13} />
            {t("auth:newCredentials")}
          </span>
          <h2 className="mb-2 text-[34px] font-extrabold tracking-[-0.04em] text-ink">
            {t("auth:createPassword")}
          </h2>
          <p className="m-0 text-sm text-ink-muted">
            {t("auth:newPasswordRule")}
          </p>
        </div>

        <form noValidate className="grid gap-[18px]" onSubmit={handleSubmit}>
          {error && (
            <div className="space-y-2">
              <InlineNotice tone="danger" title={t("auth:resetFailed")}>
                {getErrorMessage(error)}
              </InlineNotice>
              {error.message.toLowerCase().includes("expired") && (
                <div className="text-center pt-1">
                  <Link
                    to="/forgot-password"
                    className="text-xs font-bold text-accent-700 hover:underline"
                  >
                    {t("auth:requestResetLink")}
                  </Link>
                </div>
              )}
            </div>
          )}

          <Field label={t("auth:newPassword")} required>
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3 [&>svg]:text-ink-subtle">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                className="pl-10 pr-11"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("auth:atLeastEight")}
                autoComplete="new-password"
                required
                minLength={8}
              />
              <button
                className="absolute right-1 grid h-9 w-9 place-items-center border-0 bg-transparent text-ink-subtle hover:text-ink"
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={
                  showPassword ? t("auth:hidePassword") : t("auth:showPassword")
                }
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Field>

          <Field label={t("auth:confirmNew")} required>
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3 [&>svg]:text-ink-subtle">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                className="pl-10 pr-11"
                type={showConfirmPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t("auth:repeatNew")}
                autoComplete="new-password"
                required
                minLength={8}
              />
              <button
                className="absolute right-1 grid h-9 w-9 place-items-center border-0 bg-transparent text-ink-subtle hover:text-ink"
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                aria-label={
                  showConfirmPassword
                    ? t("auth:hidePassword")
                    : t("auth:showPassword")
                }
              >
                {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Field>

          <Button
            type="submit"
            className="w-full"
            icon={ArrowRight}
            disabled={!password || !confirmPassword || loading}
          >
            {loading ? t("auth:resetting") : t("auth:resetAction")}
          </Button>

          <div className="text-center pt-2">
            <Link
              to="/login"
              className="text-xs font-bold text-ink-subtle hover:text-ink hover:underline"
            >
              {t("auth:cancelSignIn")}
            </Link>
          </div>
        </form>
      </div>
    </AuthLayout>
  );
}
