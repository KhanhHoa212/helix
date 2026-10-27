import { useId, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Eye, EyeOff } from "lucide-react";
import AuthLayout from "@/layouts/AuthLayout";
import { Button, Field, InlineNotice, buttonClassName } from "@/components/ui";
import { authApi } from "@/features/auth/api/authApi";
import { normalizeApiError } from "@/shared/api/apiError";

export default function ResetPasswordPage() {
  const [search] = useSearchParams();
  const token = search.get("token");
  return <ResetPasswordForm key={token ?? ""} token={token} />;
}

function ResetPasswordForm({ token }: { token: string | null }) {
  const passwordId = useId();
  const confirmId = useId();
  const passwordRef = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending.current || !token) return;
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    pending.current = true;
    setLoading(true);
    try {
      await authApi.resetPassword(token, password);
      setPassword("");
      setConfirm("");
      setSuccess(true);
    } catch (failure) {
      setError(
        normalizeApiError(
          failure,
          "Unable to reset your password. The link may have expired.",
        ).message,
      );
    } finally {
      pending.current = false;
      setLoading(false);
    }
  };
  return (
    <AuthLayout
      title={
        !token
          ? "Invalid reset link."
          : success
            ? "Password updated."
            : "Create a new password."
      }
      note={
        !token
          ? "Request a fresh link to recover your account."
          : success
            ? "Sign in with your new password to continue."
            : "Use at least 8 characters for your new password."
      }
      busy={loading}
      initialFocusRef={passwordRef}
    >
      {!token ? (
        <div className="space-y-5">
          <InlineNotice tone="danger" title="Missing token">
            This reset link is incomplete. Please request a new password reset
            link.
          </InlineNotice>
          <Link
            to="/forgot-password"
            className={buttonClassName({ className: "min-h-12 w-full" })}
          >
            Request new link
          </Link>
        </div>
      ) : success ? (
        <div className="space-y-5">
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-line bg-brand-50 p-4"
          >
            <CheckCircle2
              className="mt-0.5 size-5 shrink-0 text-[var(--green-700)]"
              aria-hidden="true"
            />
            <p className="m-0 text-sm leading-6 text-ink-muted">
              Your password has been reset. Other devices will need to sign in
              again.
            </p>
          </div>
          <Link
            to="/login"
            className={buttonClassName({ className: "min-h-12 w-full" })}
          >
            Sign in with new password
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} aria-busy={loading}>
          <fieldset
            disabled={loading}
            className="m-0 grid min-w-0 gap-5 border-0 p-0"
          >
            <legend className="sr-only">New password</legend>
            {error ? (
              <InlineNotice tone="danger" title="Password could not be reset">
                {error}
              </InlineNotice>
            ) : null}
            <Field
              label={
                <label htmlFor={passwordId} className="cursor-pointer">
                  New password
                </label>
              }
              required
            >
              <div className="relative">
                <input
                  id={passwordId}
                  aria-label="New password"
                  ref={passwordRef}
                  className="min-h-12 pr-12 text-base"
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={8}
                  required
                  autoComplete="new-password"
                  autoFocus
                  placeholder="Create a new password"
                />
                <button
                  type="button"
                  className="absolute right-1 top-1 grid size-10 place-items-center rounded-lg text-ink-muted hover:bg-brand-50"
                  aria-label={show ? "Hide password" : "Show password"}
                  onClick={() => setShow((current) => !current)}
                >
                  {show ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </Field>
            <Field
              label={
                <label htmlFor={confirmId} className="cursor-pointer">
                  Confirm new password
                </label>
              }
              required
            >
              <div className="relative">
                <input
                  id={confirmId}
                  aria-label="Confirm new password"
                  className="min-h-12 pr-12 text-base"
                  type={showConfirm ? "text" : "password"}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  minLength={8}
                  required
                  autoComplete="new-password"
                  placeholder="Repeat your new password"
                />
                <button
                  type="button"
                  className="absolute right-1 top-1 grid size-10 place-items-center rounded-lg text-ink-muted hover:bg-brand-50"
                  aria-label={
                    showConfirm ? "Hide confirmation" : "Show confirmation"
                  }
                  onClick={() => setShowConfirm((current) => !current)}
                >
                  {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </Field>
            <Button
              type="submit"
              className="min-h-12 w-full"
              isLoading={loading}
              disabled={loading || !password || !confirm}
            >
              Reset password
            </Button>
            <Link
              to="/forgot-password"
              className="text-sm font-medium text-brand-800 hover:underline"
              aria-disabled={loading}
              tabIndex={loading ? -1 : undefined}
              onClick={(event) => {
                if (loading) event.preventDefault();
              }}
            >
              Request a new reset link
            </Link>
          </fieldset>
        </form>
      )}
      {!success ? (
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
      ) : null}
    </AuthLayout>
  );
}
