import { lazy, Suspense, type ReactNode } from "react";
import { useAuth } from "@/features/auth/AuthContext";
import { DolphinLoader } from "@/components/common/DolphinMascot";
import { useTranslation } from "@/shared/i18n";
import { usePond } from "./usePond";

const Onboarding = lazy(() => import("./StudentPondOnboarding"));

/** Server-owned adoption state follows the account, including direct/deep links. */
export default function StudentPondGate({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user?.role !== "Student") return children;
  // The sign-in and refresh responses come from the server, so an owner skips the pond request on every page load;
  // it competed with the page's own data for database time.
  if (user.hasDolphin === true) return children;
  return (
    <AdoptionGate key={user.id} name={user.fullName}>
      {children}
    </AdoptionGate>
  );
}

function AdoptionGate({
  children,
  name,
}: {
  children: ReactNode;
  name: string;
}) {
  const pond = usePond({ loadLeaderboard: false, verifyOnMount: true });
  const { t } = useTranslation("pond");
  // Keep existing owners learning during a failed background refresh.
  if (pond.state?.dolphin) return children;
  const loading = (
    <div className="grid min-h-dvh place-items-center">
      <DolphinLoader label={t("loading")} />
    </div>
  );
  if (pond.mode === "loading") return loading;
  return (
    <Suspense fallback={loading}>
      <Onboarding pond={pond} name={name} />
    </Suspense>
  );
}
