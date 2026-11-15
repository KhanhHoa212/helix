import { useEffect, useEffectEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/AuthContext";
import { useTranslation } from "@/shared/i18n";
import { toast } from "@/shared/utils/toast";
import { pondApi } from "./pondApi";

/** Active web visits count across every route, without making authentication depend on the pond. */
export default function PondLoginReward() {
  const { user, isRestoring } = useAuth();
  const userId = user?.id;
  const role = user?.role;
  const queryClient = useQueryClient();
  const { t } = useTranslation("pond");
  const notify = useEffectEvent((coins: number, pending: boolean) => {
    toast.success(t("loginReward", { coins }), {
      id: "pond-daily-login",
      duration: 2500,
      ...(pending ? { description: t("loginRewardPending") } : {}),
    });
  });

  useEffect(() => {
    if (!userId || role !== "Student" || isRestoring) return;
    const controller = new AbortController();
    let acknowledgedDay = "";
    let busy = false;
    const check = async () => {
      if (document.visibilityState === "hidden" || busy) return;
      const day = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Ho_Chi_Minh",
      }).format(new Date());
      if (acknowledgedDay === day) return;
      busy = true;
      try {
        const result = await pondApi.checkIn(controller.signal);
        if (controller.signal.aborted) return;
        acknowledgedDay = day;
        if (result.newLoginCoins > 0)
          notify(result.newLoginCoins, result.coinBalance === null);
        if (result.newLoginCoins > 0 || result.creditedCoins > 0) {
          await queryClient.invalidateQueries({ queryKey: ["student-pond"] });
        }
      } catch {
        // A pond outage must never prevent login or learning. Retry on reconnect/focus or the next tick.
      } finally {
        busy = false;
      }
    };
    void check();
    const visit = () => void check();
    const timer = window.setInterval(visit, 60_000);
    window.addEventListener("focus", visit);
    window.addEventListener("online", visit);
    document.addEventListener("visibilitychange", visit);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", visit);
      window.removeEventListener("online", visit);
      document.removeEventListener("visibilitychange", visit);
    };
  }, [userId, role, isRestoring, queryClient]);
  return null;
}
