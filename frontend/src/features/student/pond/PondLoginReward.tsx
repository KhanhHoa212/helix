import { useEffect, useEffectEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/AuthContext";
import { useTranslation } from "@/shared/i18n";
import { toast } from "@/shared/utils/toast";
import { pondApi } from "./pondApi";
import type { PondLoginResult } from "./pondTypes";

/** Active web visits count across every route, without making authentication depend on the pond. */
export default function PondLoginReward() {
  const { user, isRestoring } = useAuth();
  const userId = user?.id;
  const role = user?.role;
  const queryClient = useQueryClient();
  const { t } = useTranslation("pond");
  const notify = useEffectEvent((result: PondLoginResult) => {
    const pending = result.coinBalance === null;
    const day = result.streakDay || 1;
    if (result.chestSkin || result.chestCoins > 0) {
      toast.success(t("loginChestTitle", { streak: result.streak }), {
        id: "pond-daily-login",
        duration: 5000,
        description: result.chestSkin
          ? t("loginChestSkin", {
              coins: result.newLoginCoins,
              item: t(`items.${result.chestSkin}`, {
                defaultValue: result.chestSkin,
              }),
            })
          : t("loginChestCoins", {
              coins: result.newLoginCoins + result.chestCoins,
            }),
      });
      return;
    }
    toast.success(
      t("loginRewardStreak", { coins: result.newLoginCoins, day }),
      {
        id: "pond-daily-login",
        duration: 3000,
        description: pending
          ? t("loginRewardPending")
          : t("loginChestCountdown", { count: 7 - day }),
      },
    );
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
        if (result.newLoginCoins > 0) notify(result);
        if (
          result.newLoginCoins > 0 ||
          result.creditedCoins > 0 ||
          result.chestSkin
        ) {
          await queryClient.invalidateQueries({ queryKey: ["student-pond"] });
        }
      } catch {
        // A pond outage must never prevent login or learning. Retry on reconnect/focus or the next tick.
      } finally {
        busy = false;
      }
    };
    // Let the page load its own data first; the reward toast can arrive a few seconds later.
    const firstCheck = window.setTimeout(() => void check(), 4_000);
    const visit = () => void check();
    const timer = window.setInterval(visit, 60_000);
    window.addEventListener("focus", visit);
    window.addEventListener("online", visit);
    document.addEventListener("visibilitychange", visit);
    return () => {
      controller.abort();
      window.clearTimeout(firstCheck);
      window.clearInterval(timer);
      window.removeEventListener("focus", visit);
      window.removeEventListener("online", visit);
      document.removeEventListener("visibilitychange", visit);
    };
  }, [userId, role, isRestoring, queryClient]);
  return null;
}
