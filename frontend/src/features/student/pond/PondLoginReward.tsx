import { useEffect, useEffectEvent, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/AuthContext";
import { useTranslation } from "@/shared/i18n";
import { toast } from "@/shared/utils/toast";
import { pondApi } from "./pondApi";
import type { PondLoginResult, PondState } from "./pondTypes";

/** A page change asks again only when the last check is at least this old. */
const ROUTE_CHECK_GAP_MS = 15_000;

/**
 * The pond's daily reward is paid for a study day, on every route and without making authentication depend on the pond. Asks the server
 * about once a minute, and soon after a page change, until today is a study day, then stops for the day. The server records the day and
 * pays it, and catches up a study day a closed page missed.
 */
export default function PondLoginReward() {
  const { user, isRestoring } = useAuth();
  const userId = user?.id;
  const role = user?.role;
  const queryClient = useQueryClient();
  const { t } = useTranslation("pond");
  const { pathname } = useLocation();
  const checkSoon = useRef<(() => void) | null>(null);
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
    let studiedDay = "";
    let lastCheckAt = 0;
    let busy = false;
    const check = async () => {
      if (document.visibilityState === "hidden" || busy) return;
      const day = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Ho_Chi_Minh",
      }).format(new Date());
      if (studiedDay === day) return;
      busy = true;
      lastCheckAt = Date.now();
      try {
        const result = await pondApi.checkIn(controller.signal);
        if (controller.signal.aborted) return;
        if (result.studiedToday) studiedDay = day;
        if (result.newLoginCoins > 0) notify(result);
        // A pond already on screen still says "not studied today" until it is read again.
        const shown = queryClient.getQueryData<PondState>(["student-pond"]);
        if (
          result.newLoginCoins > 0 ||
          result.creditedCoins > 0 ||
          result.chestSkin ||
          (result.studiedToday && shown?.dolphin?.checkedInToday === false)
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
    // Finishing a lesson usually ends with a page change: ask then, after the first check and not more than every few seconds.
    checkSoon.current = () => {
      if (lastCheckAt > 0 && Date.now() - lastCheckAt >= ROUTE_CHECK_GAP_MS)
        void check();
    };
    return () => {
      checkSoon.current = null;
      controller.abort();
      window.clearTimeout(firstCheck);
      window.clearInterval(timer);
      window.removeEventListener("focus", visit);
      window.removeEventListener("online", visit);
      document.removeEventListener("visibilitychange", visit);
    };
  }, [userId, role, isRestoring, queryClient]);

  useEffect(() => {
    checkSoon.current?.();
  }, [pathname]);
  return null;
}
