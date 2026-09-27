import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Mail } from "lucide-react";
import AuthLayout from "@/layouts/AuthLayout";
import { Button, Field, InlineNotice } from "@/components/ui";
import { authApi } from "@/features/auth/api/authApi";
import { normalizeApiError } from "@/shared/api/apiError";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setError(normalized.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout centered>
      <div className="w-full">
        <div className="mb-7">
          <span className="mb-3 inline-flex items-center gap-2 text-[10px] font-extrabold tracking-[0.12em] text-accent-700">
            <KeyRound size={13} /> PASSWORD RECOVERY
          </span>
          <h2 className="mb-2 text-[34px] font-extrabold tracking-[-0.04em] text-ink">
            Reset your password.
          </h2>
          <p className="m-0 text-sm text-ink-muted">
            Enter your email and we'll send you a link to reset your password.
          </p>
        </div>

        {submitted ? (
          <div className="space-y-6">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 size={28} />
              </div>
              <h3 className="mb-1 text-base font-bold text-ink">
                Check your inbox
              </h3>
              <p className="m-0 text-sm text-ink-muted leading-relaxed">
                If an account exists with{" "}
                <strong className="font-semibold text-ink">{email}</strong>, a
                password reset link has been sent.
              </p>
              <p className="mt-2 text-xs font-medium text-amber-700">
                The link expires in <strong>15 minutes</strong> for security reasons.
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
                Send another link
              </Button>
              <div className="text-center pt-2">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-accent-700 hover:underline"
                >
                  <ArrowLeft size={14} /> Back to sign in
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <form className="grid gap-[18px]" onSubmit={handleSubmit}>
            {error && (
              <InlineNotice tone="danger" title="Error">
                {error}
              </InlineNotice>
            )}

            <Field label="Email" required>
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
              {loading ? "Sending link…" : "Send reset link"}
            </Button>

            <div className="text-center pt-2">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-subtle hover:text-ink hover:underline"
              >
                <ArrowLeft size={14} /> Back to sign in
              </Link>
            </div>
          </form>
        )}
      </div>
    </AuthLayout>
  );
}
