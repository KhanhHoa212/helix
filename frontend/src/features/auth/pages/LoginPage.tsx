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
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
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
  "/hope-school-rep": "HopeSchoolRepresentative",
};
const sharedRoots = new Set(["/profile", "/notifications"]);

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
  return sharedRoots.has(root) || routeRole[root] === role
    ? requested
    : fallback;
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
      <div className="w-full">
        <div className="mb-7">
          <span className="mb-3 inline-flex items-center gap-2 text-[10px] font-extrabold tracking-[0.12em] text-accent-700">
            <Sparkles size={13} /> WELCOME BACK
          </span>
          <h2 className="mb-2 text-[38px] font-extrabold tracking-[-0.04em] text-ink">
            Continue your journey.
          </h2>
          <p className="m-0 text-sm text-ink-muted">
            Sign in with your approved HELIX account.
          </p>
        </div>
        {error ? (
          <InlineNotice tone="danger" title="Unable to sign in">
            {error.message}
          </InlineNotice>
        ) : null}
        <div className="my-5 flex justify-center" aria-busy={loading}>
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
        <div className="my-4 flex items-center gap-3 text-[0.78rem] uppercase tracking-[0.06em] text-ink-subtle before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line before:content-[''] after:content-['']">
          <span>or use credentials when enabled</span>
        </div>
        <form className="grid gap-[18px]" onSubmit={submit} aria-busy={loading}>
          <Field label="Email" required error={error?.fieldErrors?.Email?.[0]}>
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3 [&>svg]:text-ink-subtle">
              <Mail size={18} aria-hidden="true" />
              <input
                className="pl-10"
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
            <div className="relative flex items-center [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:left-3 [&>svg]:text-ink-subtle">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                className="pl-10 pr-11"
                type={show ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
              <button
                className="absolute right-1 grid h-9 w-9 place-items-center border-0 bg-transparent text-ink-subtle"
                type="button"
                onClick={() => setShow(!show)}
                aria-label={show ? "Hide password" : "Show password"}
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Field>
          <div className="flex items-center justify-end -mt-2">
            <Link
              to="/forgot-password"
              className="text-xs font-semibold text-accent-700 hover:text-accent-800 hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <Button
            type="submit"
            className="w-full"
            icon={ArrowRight}
            disabled={!email.trim() || !password || loading}
          >
            {loading ? "Signing in…" : "Sign in"}
          </Button>
        </form>
        <p className="mb-0 mt-5 text-center text-xs text-ink-subtle">
          Access is limited to accounts approved by the program.
        </p>
      </div>
    </AuthLayout>
  );
}
