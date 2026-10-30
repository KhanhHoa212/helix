import { useTranslation } from "@/shared/i18n";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Mail,
} from "lucide-react";
import AuthLayout from "@/layouts/AuthLayout";
import { Button, Field, InlineNotice } from "@/components/ui";
import { authApi } from "@/features/auth/api/authApi";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";

export default function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim() || loading) return;

    setLoading(true);
    setError(null);

    try {
      await authApi.forgotPassword(email.trim());
      setSubmitted(true);
    } catch (err) {
      const normalized = normalizeApiError(
        err,
        "Failed to send password reset email. Please try again.",
      );
      setError(normalized);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout centered>
      <div className="w-full">
        <div className="mb-7">
          <span className="mb-3 inline-flex items-center gap-2 text-[10px] font-extrabold tracking-[0.12em] text-accent-700">
            <KeyRound size={13} />
            {t("auth:recovery")}
          </span>
          <h2 className="mb-2 text-[34px] font-extrabold tracking-[-0.04em] text-ink">
            {t("auth:resetTitle")}
          </h2>
          <p className="m-0 text-sm text-ink-muted">
            {t("auth:recoveryDescription")}
          </p>
        </div>

        {submitted ? (
          <div className="space-y-6">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 size={28} />
              </div>
              <h3 className="mb-1 text-base font-bold text-ink">
                {t("auth:checkInbox")}
              </h3>
              <p className="text-sm leading-relaxed text-ink-muted">
                {t("auth:recoverySent", { email })}
              </p>
              <p className="text-xs leading-relaxed text-ink-muted">
                {t("auth:resetExpiry")}
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => {
                  setSubmitted(false);
                }}
              >
                {t("auth:sendAnother")}
              </Button>
              <div className="text-center pt-2">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-accent-700 hover:underline"
                >
                  <ArrowLeft size={14} />
                  {t("auth:backSignIn")}
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <form className="grid gap-[18px]" onSubmit={handleSubmit}>
            {error && (
              <InlineNotice tone="danger" title={t("auth:error")}>
                {getErrorMessage(error)}
              </InlineNotice>
            )}

            <Field label={t("auth:email")} required>
              <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3 [&>svg]:text-ink-subtle">
                <Mail size={18} aria-hidden="true" />
                <input
                  className="pl-10"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your.email@example.com"
                  autoComplete="email"
                  required
                />
              </div>
            </Field>

            <Button
              type="submit"
              className="w-full"
              icon={ArrowRight}
              disabled={!email.trim() || loading}
            >
              {loading ? t("auth:sending") : t("auth:sendReset")}
            </Button>

            <div className="text-center pt-2">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-subtle hover:text-ink hover:underline"
              >
                <ArrowLeft size={14} />
                {t("auth:backSignIn")}
              </Link>
            </div>
          </form>
        )}
      </div>
    </AuthLayout>
  );
}
