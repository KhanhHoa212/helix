import { useState, type FormEvent } from "react";
import { GoogleLogin } from "@react-oauth/google";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  Sparkles,
} from "lucide-react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import AuthLayout from "@/layouts/AuthLayout";
import { Button, Field, InlineNotice } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthContext";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";
import type { AuthUser, UserRole } from "@/features/auth/types";

const routeRole: Record<string, UserRole> = {
  "/admin": "Admin",
  "/coordinator": "Coordinator",
  "/mentor": "Mentor",
  "/student": "Student",
  "/hope-school": "HopeSchoolRepresentative",
};

function safeDestination(
  requested: unknown,
  role: UserRole | null,
  fallback: string,
): string {
  if (
    typeof requested !== "string" ||
    !requested.startsWith("/") ||
    requested.startsWith("//")
  )
    return fallback;
  const root = `/${requested.split("/")[1]}`;
  return routeRole[root] === role ? requested : fallback;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    isAuthenticated,
    role,
    isRestoring,
    loginWithGoogle,
    loginWithCredentials,
    getDefaultRouteForRole,
  } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const googleClientConfigured = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

  if (!isRestoring && isAuthenticated) {
    const fallback = getDefaultRouteForRole(role);
    return (
      <Navigate
        to={safeDestination(location.state?.returnTo, role, fallback)}
        replace
      />
    );
  }

  const finish = (user: AuthUser) => {
    const fallback = getDefaultRouteForRole(user.role);
    navigate(safeDestination(location.state?.returnTo, user.role, fallback), {
      replace: true,
    });
  };
  const runLogin = async (operation: () => Promise<AuthUser>) => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      finish(await operation());
    } catch (nextError) {
      setError(
        normalizeApiError(nextError, "Sign-in failed. Please try again."),
      );
    } finally {
      setLoading(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    runLogin(() => loginWithCredentials(email.trim(), password));
  };

  return (
    <AuthLayout centered>
      <div className="login-form-shell">
        <div className="auth-form-header">
          <span className="screen-code">
            <Sparkles size={13} /> WELCOME BACK
          </span>
          <h2>Continue your journey.</h2>
          <p>Sign in with your approved HELIX account.</p>
        </div>
        {error ? (
          <InlineNotice tone="danger" title="Unable to sign in">
            {error.message}
          </InlineNotice>
        ) : null}
        <div className="google-login-slot" aria-busy={loading}>
          {googleClientConfigured ? (
            <GoogleLogin
              onSuccess={(response) => {
                const credential = response.credential;
                if (!credential) {
                  setError(
                    normalizeApiError(
                      new Error("Google did not return a sign-in credential."),
                    ),
                  );
                  return;
                }
                void runLogin(() => loginWithGoogle(credential));
              }}
              onError={() =>
                setError(
                  normalizeApiError(
                    new Error("Google sign-in was not completed."),
                  ),
                )
              }
              useOneTap={false}
            />
          ) : (
            <InlineNotice title="Google sign-in is not configured">
              Set VITE_GOOGLE_CLIENT_ID in the local frontend environment.
            </InlineNotice>
          )}
        </div>
        <div className="auth-divider">
          <span>or use credentials when enabled</span>
        </div>
        <form className="auth-form" onSubmit={submit} aria-busy={loading}>
          <Field label="Email" required error={error?.fieldErrors?.Email?.[0]}>
            <div className="input-with-icon">
              <Mail size={18} aria-hidden="true" />
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
              />
            </div>
          </Field>
          <Field
            label="Password"
            required
            error={error?.fieldErrors?.Password?.[0]}
          >
            <div className="input-with-icon">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                type={show ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                onClick={() => setShow(!show)}
                aria-label={show ? "Hide password" : "Show password"}
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Field>
          <Button
            type="submit"
            className="button--full login-submit"
            icon={ArrowRight}
            disabled={!email.trim() || !password || loading}
          >
            {loading ? "Signing in…" : "Sign in"}
          </Button>
        </form>
        <p className="auth-help">
          Access is limited to accounts approved by the program.
        </p>
      </div>
    </AuthLayout>
  );
}
