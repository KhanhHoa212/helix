import { useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowLeft, CheckCircle2, Mail } from "lucide-react";
import LoginShell from "@/features/auth/components/LoginShell";
import { DolphinSpinner } from "@/components/common/DolphinMascot";
import { Button, Field } from "@/components/ui";
import { authApi } from "@/features/auth/api/authApi";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";

export default function ForgotPasswordPage() {
  const { t } = useTranslation();
  const emailId = useId();
  const emailRef = useRef<HTMLInputElement>(null);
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
    <LoginShell
      busy={loading}
      initialFocusRef={emailRef}
      title={t("auth:resetTitle")}
      closeTo="/login"
      closeLabel={t("auth:backSignIn")}
    >
      <div className="mb-6">
        <h1 className="m-0 text-[28px] font-semibold leading-tight tracking-[-0.025em] text-ink max-sm:text-[26px]">
          {t("auth:resetTitle")}
        </h1>
        <p className="mb-0 mt-2 text-sm leading-6 text-ink-muted">
          {t("auth:recoveryDescription")}
        </p>
      </div>

      {submitted ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-5 text-center">
            <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 size={26} aria-hidden="true" />
            </div>
            <h2 className="mb-1 text-base font-semibold text-ink">
              {t("auth:checkInbox")}
            </h2>
            <p className="text-sm leading-relaxed text-ink-muted">
              {t("auth:recoverySent", { email })}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              {t("auth:resetExpiry")}
            </p>
          </div>

          <Button
            variant="secondary"
            className="min-h-12 w-full rounded-xl md:min-h-12"
            onClick={() => {
              setSubmitted(false);
            }}
          >
            {t("auth:sendAnother")}
          </Button>
          <div className="text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-ink underline-offset-4 hover:underline"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              {t("auth:backSignIn")}
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} aria-busy={loading}>
          <Field
            label={
              <label htmlFor={emailId} className="cursor-pointer">
                {t("auth:email")}
              </label>
            }
            required
            className="gap-3 [&>span:first-child]:text-sm [&>span:first-child]:font-medium [&>span:first-child]:leading-5"
          >
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3.5 [&>svg]:text-ink-subtle">
              <Mail size={17} aria-hidden="true" />
              <input
                ref={emailRef}
                id={emailId}
                name="email"
                className="h-12 w-full rounded-xl pl-10 pr-3.5 text-base transition-colors focus:ring-2 md:text-sm"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={t("auth:enterEmail")}
                autoComplete="email"
                required
                readOnly={loading}
              />
            </div>
          </Field>

          {error ? (
            <div
              className="mt-3.5 flex items-center gap-2.5 rounded-xl border border-red-200/90 bg-red-50/80 px-3.5 py-2.5 text-[13px] text-red-700 shadow-xs"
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
          ) : null}

          <Button
            type="submit"
            className="mt-5 min-h-12 w-full rounded-xl aria-disabled:cursor-wait md:min-h-12"
            disabled={!email.trim()}
            aria-disabled={loading || undefined}
            aria-busy={loading || undefined}
            leadingIcon={loading ? <DolphinSpinner size={18} /> : undefined}
          >
            {loading ? t("auth:sending") : t("auth:sendReset")}
          </Button>

          <div className="mt-4 text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted underline-offset-4 hover:text-ink hover:underline"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              {t("auth:backSignIn")}
            </Link>
          </div>
        </form>
      )}
    </LoginShell>
  );
}
