import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Award,
  BookOpen,
  Building2,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Compass,
  GraduationCap,
  KeyRound,
  Mail,
  Phone,
  Shield,
  ShieldCheck,
  User,
} from "lucide-react";
import { buttonClassName, StatusBadge } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { useAuth } from "@/features/auth/AuthContext";
import { accountApi, accountKeys } from "@/features/account/api/accountApi";
import { ProfileDetailsSection } from "@/features/account/components/ProfileDetailsSection";
import { SecuritySection } from "@/features/account/components/SecuritySection";
import { GoogleCalendarPanel } from "@/features/sessions/components/GoogleCalendarConnection";
import type { UserRole } from "@/features/auth/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { getLocale, useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}

type RoleTranslationKey =
  | "account:roles.Admin"
  | "account:roles.Coordinator"
  | "account:roles.Mentor"
  | "account:roles.Student"
  | "account:roles.HopeSchoolRepresentative";

const ROLE_CONFIG: Record<
  UserRole,
  {
    labelKey: RoleTranslationKey;
    style: string;
    icon: typeof Shield;
  }
> = {
  Admin: {
    labelKey: "account:roles.Admin",
    style: "bg-purple-50 text-purple-700 border-purple-200",
    icon: Shield,
  },
  Coordinator: {
    labelKey: "account:roles.Coordinator",
    style: "bg-sky-50 text-sky-700 border-sky-200",
    icon: Compass,
  },
  Mentor: {
    labelKey: "account:roles.Mentor",
    style: "bg-blue-50 text-blue-700 border-blue-200",
    icon: Award,
  },
  Student: {
    labelKey: "account:roles.Student",
    style: "bg-emerald-50 text-emerald-700 border-emerald-200",
    icon: GraduationCap,
  },
  HopeSchoolRepresentative: {
    labelKey: "account:roles.HopeSchoolRepresentative",
    style: "bg-indigo-50 text-indigo-700 border-indigo-200",
    icon: Building2,
  },
};

const calendarRoles = new Set<UserRole>([
  "Admin",
  "Coordinator",
  "Mentor",
  "Student",
]);
type ProfileTab = "personal" | "security" | "calendar";

/** Self-service account page shared by every role (`/profile`). */
export default function ProfileSettingsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const hasCalendar = Boolean(user && calendarRoles.has(user.role));
  const [activeTab, setActiveTab] = useState<ProfileTab>(() => {
    const requested = searchParams.get("tab");
    if (requested === "security") return "security";
    return requested === "calendar" && hasCalendar ? "calendar" : "personal";
  });
  const userId = user?.id ?? 0;
  const profile = useApiResource(
    (signal) => accountApi.getMe({ signal }),
    [userId],
    { queryKey: accountKeys.me(userId), enabled: userId > 0 },
  );

  const roleMeta = profile.data ? ROLE_CONFIG[profile.data.role] : null;
  const RoleIcon = roleMeta?.icon ?? Shield;

  const createdAt = profile.data?.createdAt
    ? new Intl.DateTimeFormat(getLocale(), {
        dateStyle: "long",
      }).format(new Date(profile.data.createdAt))
    : "";

  return (
    <div className="space-y-6">
      {profile.loading ? (
        <LoadingState label={t("account:loading")} />
      ) : profile.error || !profile.data ? (
        <ErrorState error={profile.error} onRetry={profile.reload} />
      ) : (
        <>
          {/* Clean Profile Identity Card (No background banner, simple & professional) */}
          <section
            aria-label="Profile summary"
            className="rounded-2xl border border-line bg-white p-5 shadow-xs sm:p-6"
          >
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                {/* Circular Avatar */}
                <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-50 text-xl font-bold text-brand-700 ring-2 ring-line shadow-2xs sm:h-20 sm:w-20 sm:text-2xl">
                  <span>{initialsOf(profile.data.fullName)}</span>
                  {profile.data.avatarUrl ? (
                    <img
                      src={profile.data.avatarUrl}
                      alt={t("account:avatar.alt", {
                        name: profile.data.fullName,
                      })}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  ) : null}
                </div>

                {/* Name and Badges */}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="m-0 truncate text-xl font-bold text-ink sm:text-2xl">
                      {profile.data.fullName}
                    </h1>
                    {roleMeta ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
                          roleMeta.style,
                        )}
                      >
                        <RoleIcon size={13} className="shrink-0" />
                        {t(roleMeta.labelKey)}
                      </span>
                    ) : null}
                    <StatusBadge status={profile.data.status} />
                  </div>

                  {/* Metadata line */}
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <Mail size={13} className="text-slate-400" />
                      {profile.data.email}
                    </span>
                    {profile.data.phone ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Phone size={13} className="text-slate-400" />
                        {profile.data.phone}
                      </span>
                    ) : null}
                    {createdAt ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar size={13} className="text-slate-400" />
                        <span>
                          {t("account:personal.createdAt")}: {createdAt}
                        </span>
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Quick Security Status summary */}
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium",
                    profile.data.isGoogleLinked
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-slate-50 text-slate-600",
                  )}
                >
                  <CheckCircle2
                    size={13}
                    className={
                      profile.data.isGoogleLinked
                        ? "text-emerald-600"
                        : "text-slate-400"
                    }
                  />
                  {profile.data.isGoogleLinked
                    ? t("account:security.googleLinked")
                    : t("account:security.googleNotLinked")}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab("security")}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors hover:border-brand-300",
                    profile.data.hasPassword
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-amber-200 bg-amber-50 text-amber-800",
                  )}
                >
                  <KeyRound
                    size={13}
                    className={
                      profile.data.hasPassword
                        ? "text-emerald-600"
                        : "text-amber-600"
                    }
                  />
                  {profile.data.hasPassword
                    ? t("account:security.passwordSet")
                    : t("account:security.passwordNotSet")}
                </button>
              </div>
            </div>
          </section>

          {/* Tab Navigation */}
          <div
            className="flex gap-6 border-b border-line px-1"
            role="tablist"
            aria-label="Profile navigation tabs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "personal"}
              onClick={() => setActiveTab("personal")}
              className={cn(
                "flex cursor-pointer items-center gap-2 border-b-2 pb-3 pt-1 text-sm font-bold transition-colors",
                activeTab === "personal"
                  ? "border-brand-600 text-brand-700"
                  : "border-transparent text-ink-muted hover:border-slate-300 hover:text-ink",
              )}
            >
              <User size={16} />
              {t("account:personal.title")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "security"}
              onClick={() => setActiveTab("security")}
              className={cn(
                "flex cursor-pointer items-center gap-2 border-b-2 pb-3 pt-1 text-sm font-bold transition-colors",
                activeTab === "security"
                  ? "border-brand-600 text-brand-700"
                  : "border-transparent text-ink-muted hover:border-slate-300 hover:text-ink",
              )}
            >
              <ShieldCheck size={16} />
              {t("account:security.title")}
            </button>
            {hasCalendar ? (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "calendar"}
                onClick={() => setActiveTab("calendar")}
                className={cn(
                  "flex cursor-pointer items-center gap-2 border-b-2 pb-3 pt-1 text-sm font-bold transition-colors",
                  activeTab === "calendar"
                    ? "border-brand-600 text-brand-700"
                    : "border-transparent text-ink-muted hover:border-slate-300 hover:text-ink",
                )}
              >
                <CalendarDays size={16} />
                Google Calendar
              </button>
            ) : null}
          </div>

          {/* Active Tab View */}
          {activeTab === "personal" ? (
            <div className="space-y-6">
              <ProfileDetailsSection
                key={profile.data.id}
                profile={profile.data}
              />

              {profile.data.role === "Student" ? (
                <section
                  aria-label={t("account:learningProfile.title")}
                  className="flex flex-col items-start justify-between gap-4 rounded-xl border border-brand-200 bg-gradient-to-r from-brand-50/80 via-white to-sky-50/60 p-5 shadow-xs sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-white shadow-xs">
                      <BookOpen size={20} />
                    </div>
                    <div>
                      <h3 className="m-0 text-sm font-bold text-brand-900">
                        {t("account:learningProfile.title")}
                      </h3>
                      <p className="m-0 mt-1 max-w-xl text-xs leading-relaxed text-ink-muted">
                        {t("account:learningProfile.description")}
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/student/proficiency"
                    className={buttonClassName({
                      variant: "outline",
                      size: "sm",
                      className: "shrink-0 gap-1.5",
                    })}
                  >
                    {t("account:learningProfile.open")}
                    <ChevronRight size={15} />
                  </Link>
                </section>
              ) : null}
            </div>
          ) : activeTab === "calendar" ? (
            <GoogleCalendarPanel />
          ) : (
            <SecuritySection
              key={`security-${profile.data.id}`}
              profile={profile.data}
            />
          )}
        </>
      )}
    </div>
  );
}
