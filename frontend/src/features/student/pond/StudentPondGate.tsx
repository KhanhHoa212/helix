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
  return (
    <AdoptionGate
      key={user.id}
      name={user.fullName}
      owner={user.hasDolphin === true}
    >
      {children}
    </AdoptionGate>
  );
}

function AdoptionGate({
  children,
  name,
  owner,
}: {
  children: ReactNode;
  name: string;
  /** The sign-in response already says this account owns a dolphin. */
  owner: boolean;
}) {
  const pond = usePond({ loadLeaderboard: false, verifyOnMount: true });
  const { t } = useTranslation("pond");
  // Keep existing owners learning during a failed background refresh.
  if (pond.state?.dolphin) return children;
  // A known owner opens the page at once; the pond is still checked in the background and the adoption step only
  // appears if the server then reports no dolphin.
  if (owner && pond.mode !== "live") return children;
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
