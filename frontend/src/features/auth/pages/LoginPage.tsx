import { useTranslation } from "@/shared/i18n";
import { useLanguage } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { GoogleLogin } from "@react-oauth/google";
import { AlertCircle, ArrowUpSquare, Eye, EyeOff } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import LoginShell from "@/features/auth/components/LoginShell";
import { Button, Field, InlineNotice } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthContext";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";
import type { AuthUser, UserRole } from "@/features/auth/types";
import { DolphinSpinner } from "@/components/common/DolphinMascot";
import { googleCalendarApi } from "@/features/sessions/api/googleCalendarApi";

const calendarRoles = new Set<UserRole>([
  "Admin",
  "Coordinator",
  "Mentor",
  "Student",
]);

/**
 * Right after a Google sign-in, offer Google Calendar once for that same Google account: Google preselects the account and
 * only asks for consent. Returns false (sign-in continues normally) when it was already offered, is not set up, or fails.
 */
async function offerGoogleCalendar(user: AuthUser): Promise<boolean> {
  if (!calendarRoles.has(user.role)) return false;
  try {
    const { authorizationUrl } = await googleCalendarApi.connect({
      afterGoogleSignIn: true,
    });
    const url = new URL(authorizationUrl);
    if (
      url.origin !== "https://accounts.google.com" ||
      url.pathname !== "/o/oauth2/v2/auth"
    )
      return false;
    window.location.assign(authorizationUrl);
    return true;
  } catch {
    return false;
  }
}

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
  const { t } = useTranslation();
  const language = useLanguage();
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
  const emailId = useId();
  const passwordId = useId();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const googleRef = useRef<HTMLDivElement>(null);
  const loginInFlight = useRef(false);
  const [googleWidth, setGoogleWidth] = useState(400);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [capsLockActive, setCapsLockActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const googleClientConfigured = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);
  const busy = loading || isRestoring;
  const isAuthError = Boolean(
    error &&
      (error.status === 401 ||
        error.code === "AUTH_INVALID_CREDENTIALS" ||
        error.message === "Invalid email or password."),
  );

  useEffect(() => {
    const container = googleRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => {
      setGoogleWidth(
        Math.max(1, Math.min(400, Math.floor(entry.contentRect.width))),
      );
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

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
  const runLogin = async (
    operation: () => Promise<AuthUser>,
    viaGoogle = false,
  ) => {
    if (loginInFlight.current || isRestoring) return;
    loginInFlight.current = true;
    setLoading(true);
    setError(null);
    try {
      const user = await operation();
      if (viaGoogle && (await offerGoogleCalendar(user))) return;
      finish(user);
    } catch (nextError) {
      setError(
        normalizeApiError(nextError, "Sign-in failed. Please try again."),
      );
      passwordRef.current?.focus();
      passwordRef.current?.select();
    } finally {
      loginInFlight.current = false;
      setLoading(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    runLogin(() => loginWithCredentials(email.trim(), password));
  };

  return (
    <LoginShell busy={loading} initialFocusRef={emailRef}>
      <div className="mb-6">
        <h1 className="m-0 text-[28px] font-semibold leading-tight tracking-[-0.025em] text-ink max-sm:text-[26px]">
          {t("auth:backLearning")}
        </h1>
        <p className="mb-0 mt-2 text-sm leading-6 text-ink-muted">
          {t("auth:workspace")}
        </p>
      </div>
      <form onSubmit={submit} aria-busy={busy}>
        <div className="grid gap-4">
          <Field
            label={
              <label htmlFor={emailId} className="cursor-pointer">
                {t("auth:email")}
              </label>
            }
            error={error?.fieldErrors?.Email?.[0]}
            className="gap-3 [&>span:first-child]:text-sm [&>span:first-child]:font-medium [&>span:first-child]:leading-5"
          >
            <input
              ref={emailRef}
              id={emailId}
              name="email"
              className={`h-12 rounded-xl px-3.5 text-base md:text-sm focus:ring-2 transition-colors ${
                isAuthError
                  ? "border-red-400 focus:border-red-500 focus:ring-red-100"
                  : ""
              }`}
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (error) setError(null);
              }}
              autoComplete="email"
              placeholder={t("auth:enterEmail")}
              required
              readOnly={busy}
              aria-invalid={
                Boolean(error?.fieldErrors?.Email?.length) ||
                isAuthError ||
                undefined
              }
            />
          </Field>
          <div className="relative">
            <Field
              label={
                <label htmlFor={passwordId} className="cursor-pointer">
                  {t("auth:password")}
                </label>
              }
              error={error?.fieldErrors?.Password?.[0]}
              className="gap-3 [&>span:first-child]:text-sm [&>span:first-child]:font-medium [&>span:first-child]:leading-5"
            >
              <div className="relative">
                <input
                  ref={passwordRef}
                  id={passwordId}
                  name="password"
                  className={`h-12 rounded-xl px-3.5 pr-12 text-base md:text-sm focus:ring-2 transition-colors ${
                    isAuthError
                      ? "border-red-400 focus:border-red-500 focus:ring-red-100"
                      : ""
                  }`}
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (error) setError(null);
                  }}
                  onKeyDown={(e) =>
                    setCapsLockActive(e.getModifierState("CapsLock"))
                  }
                  onKeyUp={(e) =>
                    setCapsLockActive(e.getModifierState("CapsLock"))
                  }
                  onBlur={() => setCapsLockActive(false)}
                  autoComplete="current-password"
                  placeholder={t("auth:enterPassword")}
                  required
                  readOnly={busy}
                  aria-invalid={
                    Boolean(error?.fieldErrors?.Password?.length) ||
                    isAuthError ||
                    undefined
                  }
                />
                <button
                  className="absolute inset-y-0 right-1 my-auto grid size-10 place-items-center rounded-lg border-0 bg-transparent text-ink-subtle transition-colors hover:bg-brand-50 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-wait"
                  type="button"
                  onClick={() => setShow(!show)}
                  aria-label={
                    show ? t("auth:hidePassword") : t("auth:showPassword")
                  }
                  aria-pressed={show}
                  disabled={busy}
                >
                  {show ? (
                    <EyeOff size={18} aria-hidden="true" />
                  ) : (
                    <Eye size={18} aria-hidden="true" />
                  )}
                </button>
              </div>
              {capsLockActive && (
                <div
                  className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-amber-700"
                  role="status"
                  aria-live="polite"
                >
                  <ArrowUpSquare
                    size={14}
                    className="shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                  <span>{t("auth:capsLockWarning")}</span>
                </div>
              )}
            </Field>
            <Link
              to="/forgot-password"
              className="absolute right-0 top-0 min-h-8 text-sm leading-5 text-ink underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              {t("auth:forgotPassword")}
            </Link>
          </div>
        </div>
        {error ? (
          <div
            className="mt-3.5 flex items-center gap-2.5 rounded-xl border border-red-200/90 bg-red-50/80 px-3.5 py-2.5 text-[13px] text-red-700 shadow-xs animate-in fade-in slide-in-from-top-1 duration-200"
            role="alert"
          >
            <AlertCircle
              size={16}
              className="shrink-0 text-red-500"
              aria-hidden="true"
            />
            <span className="flex-1 leading-snug font-medium">
              {getErrorMessage(error)}
            </span>
          </div>
        ) : null}
        <Button
          type="submit"
          className="mt-5 min-h-12 w-full rounded-xl aria-disabled:cursor-wait md:min-h-12"
          disabled={!email.trim() || !password}
          aria-disabled={busy || undefined}
          aria-busy={busy || undefined}
          leadingIcon={busy ? <DolphinSpinner size={18} /> : undefined}
        >
          {t("auth:signIn")}
        </Button>
      </form>
      <div className="my-4 flex items-center gap-3 text-xs text-ink-subtle before:h-px before:flex-1 before:bg-line-dark after:h-px after:flex-1 after:bg-line-dark before:content-[''] after:content-['']">
        <span>{t("auth:continueWith")}</span>
      </div>
      <div
        ref={googleRef}
        className="login-google flex min-h-12 items-center justify-center"
        aria-busy={busy}
        inert={busy || undefined}
      >
        {googleClientConfigured ? (
          <GoogleLogin
            onSuccess={(response) => {
              const credential = response.credential;
              if (!credential) {
                setError(
                  normalizeApiError(
                    new ApiError({
                      message: "Google did not return a sign-in credential.",
                      code: "GOOGLE_CREDENTIAL_MISSING",
                    }),
                  ),
                );
                return;
              }
              void runLogin(() => loginWithGoogle(credential), true);
            }}
            onError={() =>
              setError(
                normalizeApiError(
                  new ApiError({
                    message: "Google sign-in was not completed.",
                    code: "GOOGLE_SIGN_IN_CANCELLED",
                  }),
                ),
              )
            }
            useOneTap={false}
            width={googleWidth}
            // Medium disables Google's personalized avatar/name layout, whose
            // content cannot be centered through the supported button options.
            size="medium"
            logo_alignment="center"
            text="continue_with"
            shape="rectangular"
            theme="outline"
            locale={language}
          />
        ) : (
          <InlineNotice title={t("auth:googleUnavailable")}>
            {t("auth:continueEmail")}
          </InlineNotice>
        )}
      </div>
      <p className="mb-0 mt-4 text-xs leading-5 text-ink-subtle">
        {t("auth:approvedAccounts")}
      </p>
    </LoginShell>
  );
}
