import { useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import AuthLayout from "@/layouts/AuthLayout";
import { Button, Field, InlineNotice } from "@/components/ui";
import { authApi } from "@/features/auth/api/authApi";
import { normalizeApiError } from "@/shared/api/apiError";

export default function ForgotPasswordPage() {
  const emailId = useId();
  const emailRef = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim() || pending.current) return;
    pending.current = true;
    setLoading(true);
    setError(null);
    const submittedEmail = email.trim();
    try {
      await authApi.forgotPassword(submittedEmail);
      setEmail(submittedEmail);
      setSubmitted(true);
    } catch (failure) {
      setError(
        normalizeApiError(
          failure,
          "Unable to send a reset link. Please try again.",
        ).message,
      );
    } finally {
      pending.current = false;
      setLoading(false);
    }
  };
  return (
    <AuthLayout
      title={submitted ? "Check your inbox." : "Forgot your password?"}
      note={
        submitted
          ? "Your next step is in your email."
          : "Enter your account email to receive a reset link."
      }
      busy={loading}
      initialFocusRef={emailRef}
    >
      {submitted ? (
        <div className="space-y-5">
          <div
            className="flex items-start gap-3 rounded-xl border border-line bg-brand-50 p-4"
            role="status"
          >
            <CheckCircle2
              className="mt-0.5 size-5 shrink-0 text-[var(--green-700)]"
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-2 text-sm leading-6 text-ink-muted">
              <p className="m-0">
                If an account exists for{" "}
                <strong className="break-words text-ink [overflow-wrap:anywhere]">
                  {email}
                </strong>
                , a password reset link has been sent.
              </p>
              <p className="m-0 text-xs">
                The link expires in 15 minutes. Check your spam folder too.
              </p>
            </div>
          </div>
          <Button
            className="min-h-12 w-full"
            variant="outline"
            onClick={() => {
              setSubmitted(false);
              setError(null);
            }}
          >
            Send another link
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} aria-busy={loading}>
          <fieldset
            disabled={loading}
            className="m-0 grid min-w-0 gap-5 border-0 p-0"
          >
            <legend className="sr-only">Password recovery</legend>
            {error ? (
              <InlineNotice tone="danger" title="Reset link could not be sent">
                {error}
              </InlineNotice>
            ) : null}
            <Field
              label={
                <label htmlFor={emailId} className="cursor-pointer">
                  Email
                </label>
              }
              required
            >
              <input
                id={emailId}
                aria-label="Email"
                ref={emailRef}
                type="email"
                autoComplete="email"
                autoFocus
                required
                className="min-h-12 text-base"
                placeholder="Enter your email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <Button
              type="submit"
              className="min-h-12 w-full"
              isLoading={loading}
              disabled={!email.trim() || loading}
            >
              Send reset link
            </Button>
          </fieldset>
        </form>
      )}
      <Link
        to="/login"
        aria-disabled={loading}
        tabIndex={loading ? -1 : undefined}
        onClick={(event) => {
          if (loading) event.preventDefault();
        }}
        className="mt-5 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-brand-800 hover:underline"
      >
        <ArrowLeft size={16} aria-hidden="true" /> Back to sign in
      </Link>
    </AuthLayout>
  );
}
