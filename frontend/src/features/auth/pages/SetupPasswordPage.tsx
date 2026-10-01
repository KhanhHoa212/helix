import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Eye, EyeOff, LockKeyhole, ArrowRight } from "lucide-react";
import AuthLayout from "@/layouts/AuthLayout";
import { Button, Field, InlineNotice } from "@/components/ui";
import client from "@/shared/api/client";
import { normalizeApiError } from "@/shared/api/apiError";

export default function SetupPasswordPage() {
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError("Activation token is missing. Please click the link sent to your email.");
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
      setError(normalized.message);
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <AuthLayout
        title="Activate your account"
        note="Set up your password to access HELIX"
      >
        <div className="space-y-4">
          <InlineNotice tone="danger" title="Invalid activation link">
            The activation link is missing required authentication parameters. Please check your email or contact an Administrator for support.
          </InlineNotice>
          <div className="text-center pt-2">
            <Link
              to="/login"
              className="text-sm font-bold text-accent-700 hover:underline"
            >
              Back to Sign in
            </Link>
          </div>
        </div>
      </AuthLayout>
    );
  }

  if (success) {
    return (
      <AuthLayout
        title="Account activated!"
        note="Your student account is ready"
      >
        <div className="space-y-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 size={36} />
          </div>

          <div className="space-y-2">
            <p className="text-sm text-ink-muted">
              Your password has been successfully set. You can now sign in with your email and new password to begin learning.
            </p>
          </div>

          <Button
            variant="primary"
            icon={ArrowRight}
            onClick={() => navigate("/login")}
            className="w-full"
          >
            Sign in now
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Set up password"
      note="Enter a new password for your HELIX student account"
    >
      <div className="space-y-4">
        {error && (
          <InlineNotice tone="danger" title="Password setup failed">
            {error}
          </InlineNotice>
        )}

        <form onSubmit={handleSubmit} className="grid gap-[18px]">
          <Field label="New password" required>
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3 [&>svg]:text-ink-subtle">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                className="pl-10 pr-11"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                required
                minLength={8}
                autoComplete="new-password"
              />
              <button
                type="button"
                className="absolute right-2.5 flex h-7 w-7 items-center justify-center text-ink-subtle hover:text-ink"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </Field>

          <Field label="Confirm password" required>
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3 [&>svg]:text-ink-subtle">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                className="pl-10 pr-11"
                type={showConfirmPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                required
                minLength={8}
                autoComplete="new-password"
              />
              <button
                type="button"
                className="absolute right-2.5 flex h-7 w-7 items-center justify-center text-ink-subtle hover:text-ink"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                tabIndex={-1}
              >
                {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </Field>

          <p className="text-xs text-ink-muted">
            • Minimum 8 characters.<br />
            • This activation link is valid for 72 hours and can only be used once.
          </p>

          <Button
            type="submit"
            variant="primary"
            disabled={loading}
            className="w-full mt-2"
          >
            {loading ? "Processing..." : "Activate account"}
          </Button>

          <div className="text-center pt-2">
            <Link
              to="/login"
              className="text-xs font-semibold text-ink-muted hover:text-ink"
            >
              Back to Sign in
            </Link>
          </div>
        </form>
      </div>
    </AuthLayout>
  );
}
