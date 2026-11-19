import { useTranslation } from "@/shared/i18n";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useOneTimeLinkToken } from "@/features/auth/hooks/useOneTimeLinkToken";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
  ArrowRight,
} from "lucide-react";
import AuthLayout from "@/layouts/AuthLayout";
import { Button, Field, InlineNotice } from "@/components/ui";
import client from "@/shared/api/client";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";

export default function SetupPasswordPage() {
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError(
        new ApiError({
          message:
            "Activation token is missing. Please click the link sent to your email.",
          code: "ACTIVATION_TOKEN_MISSING",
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
      await client.post("/auth/setup-password", {
        token,
        password,
      });
      setSuccess(true);
    } catch (err) {
      const normalized = normalizeApiError(
        err,
        "Unable to set up password. The link may have expired or is invalid.",
      );
      setError(normalized);
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <AuthLayout title={t("auth:activateTitle")} note={t("auth:setupAccess")}>
        <div className="space-y-4">
          <InlineNotice tone="danger" title={t("auth:invalidActivation")}>
            {t("auth:invalidActivationDescription")}
          </InlineNotice>
          <div className="text-center pt-2">
            <Link
              to="/login"
              className="text-sm font-bold text-accent-700 hover:underline"
            >
              {t("auth:backSignInCapital")}
            </Link>
          </div>
        </div>
      </AuthLayout>
    );
  }

  if (success) {
    return (
      <AuthLayout title={t("auth:activated")} note={t("auth:accountReady")}>
        <div className="space-y-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 size={36} />
          </div>

          <div className="space-y-2">
            <p className="text-sm text-ink-muted">
              {t("auth:activatedDescription")}
            </p>
          </div>

          <Button
            variant="primary"
            icon={ArrowRight}
            onClick={() => navigate("/login")}
            className="w-full"
          >
            {t("auth:signInNow")}
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t("auth:setupTitle")} note={t("auth:setupDescription")}>
      <div className="space-y-4">
        {error && (
          <InlineNotice tone="danger" title={t("auth:setupFailed")}>
            {getErrorMessage(error)}
          </InlineNotice>
        )}

        <form noValidate onSubmit={handleSubmit} className="grid gap-[18px]">
          <Field label={t("auth:newPasswordLower")} required>
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3 [&>svg]:text-ink-subtle">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                className="pl-10 pr-11"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("auth:minimumEight")}
                required
                minLength={8}
                autoComplete="new-password"
              />
              <button
                type="button"
                className="absolute right-2.5 flex h-7 w-7 items-center justify-center text-ink-subtle hover:text-ink"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={
                  showPassword ? t("auth:hidePassword") : t("auth:showPassword")
                }
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </Field>

          <Field label={t("auth:confirmPasswordLower")} required>
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3 [&>svg]:text-ink-subtle">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                className="pl-10 pr-11"
                type={showConfirmPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t("auth:reenter")}
                required
                minLength={8}
                autoComplete="new-password"
              />
              <button
                type="button"
                className="absolute right-2.5 flex h-7 w-7 items-center justify-center text-ink-subtle hover:text-ink"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                aria-label={
                  showConfirmPassword
                    ? t("auth:hidePassword")
                    : t("auth:showPassword")
                }
              >
                {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </Field>

          <p className="text-xs text-ink-muted">
            {t("auth:passwordRule")}
            <br />
            {t("auth:activationRule")}
          </p>

          <Button
            type="submit"
            variant="primary"
            disabled={loading}
            className="w-full mt-2"
          >
            {loading ? t("common:actions.working") : t("auth:activate")}
          </Button>

          <div className="text-center pt-2">
            <Link
              to="/login"
              className="text-xs font-semibold text-ink-muted hover:text-ink"
            >
              {t("auth:backSignInCapital")}
            </Link>
          </div>
        </form>
      </div>
    </AuthLayout>
  );
}
