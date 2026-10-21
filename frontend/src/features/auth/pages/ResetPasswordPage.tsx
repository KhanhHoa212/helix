import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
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
import { normalizeApiError } from "@/shared/api/apiError";

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!token) {
      setError("Reset token is missing. Please click the link received in your email.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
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
      setError(normalized.message);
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
              <ShieldCheck size={13} /> PASSWORD RESET
            </span>
            <h2 className="mb-2 text-[34px] font-extrabold tracking-[-0.04em] text-ink">
              Invalid reset link.
            </h2>
          </div>
          <div className="space-y-4">
            <InlineNotice tone="danger" title="Missing token">
              The password reset link is invalid or incomplete. Please request a new password reset link.
            </InlineNotice>
            <div className="pt-2 flex flex-col gap-2">
              <Button
                variant="primary"
                onClick={() => navigate("/forgot-password")}
                className="w-full"
              >
                Request new link
              </Button>
              <div className="text-center pt-2">
                <Link
                  to="/login"
                  className="text-xs font-bold text-accent-700 hover:underline"
                >
                  Back to sign in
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
              Password reset complete!
            </h2>
            <p className="m-0 text-sm text-ink-muted leading-relaxed">
              Your password has been successfully updated. For security, other devices can no longer renew their session.
            </p>
          </div>

          <Button
            variant="primary"
            className="w-full"
            icon={ArrowRight}
            onClick={() => navigate("/login")}
          >
            Sign in with new password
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
            <ShieldCheck size={13} /> NEW CREDENTIALS
          </span>
          <h2 className="mb-2 text-[34px] font-extrabold tracking-[-0.04em] text-ink">
            Create new password.
          </h2>
          <p className="m-0 text-sm text-ink-muted">
            Your new password must be at least 8 characters long.
          </p>
        </div>

        <form className="grid gap-[18px]" onSubmit={handleSubmit}>
          {error && (
            <div className="space-y-2">
              <InlineNotice tone="danger" title="Reset failed">
                {error}
              </InlineNotice>
              {error.toLowerCase().includes("expired") && (
                <div className="text-center pt-1">
                  <Link
                    to="/forgot-password"
                    className="text-xs font-bold text-accent-700 hover:underline"
                  >
                    Request a new 15-minute reset link &rarr;
                  </Link>
                </div>
              )}
            </div>
          )}

          <Field label="New Password" required>
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3 [&>svg]:text-ink-subtle">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                className="pl-10 pr-11"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                required
                minLength={8}
              />
              <button
                className="absolute right-1 grid h-9 w-9 place-items-center border-0 bg-transparent text-ink-subtle hover:text-ink"
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Field>

          <Field label="Confirm New Password" required>
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3 [&>svg]:text-ink-subtle">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                className="pl-10 pr-11"
                type={showConfirmPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat new password"
                autoComplete="new-password"
                required
                minLength={8}
              />
              <button
                className="absolute right-1 grid h-9 w-9 place-items-center border-0 bg-transparent text-ink-subtle hover:text-ink"
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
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
            {loading ? "Resetting password…" : "Reset password"}
          </Button>

          <div className="text-center pt-2">
            <Link
              to="/login"
              className="text-xs font-bold text-ink-subtle hover:text-ink hover:underline"
            >
              Cancel and return to sign in
            </Link>
          </div>
        </form>
      </div>
    </AuthLayout>
  );
}
