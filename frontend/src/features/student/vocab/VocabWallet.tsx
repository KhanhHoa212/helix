import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { VOCAB_KEY, vocabApi } from "./vocabApi";
import type { VocabOverview } from "./vocabTypes";
import { toPagePx } from "@/shared/utils/zoom";

type Celebrate = (options: {
  amount: number;
  /** Where the coins fly from; the screen centre when missing. */
  origin?: HTMLElement | null;
  /** Wallet balance after the server credited the coins; null when banked for a dolphin. */
  balance?: number | null;
  /** Coins still waiting for a dolphin, from the same server reply. */
  pending?: number;
}) => void;

const WalletContext = createContext<Celebrate>(() => undefined);

/** Fly coins into the wallet that sits on every vocabulary screen. */
export function useVocabWallet() {
  return useContext(WalletContext);
}

const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Keeps the pond wallet visible while learning. When the server credits coins,
 * golden coins fly from where they were earned into the wallet, then the
 * balance counts up so the learner sees exactly where the coins went.
 */
export function VocabWalletProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation("vocab");
  const overview = useQuery({
    queryKey: VOCAB_KEY,
    queryFn: vocabApi.overview,
  });
  const queryClient = useQueryClient();
  const walletRef = useRef<HTMLAnchorElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const [override, setOverride] = useState<{
    balance: number | null;
    pending: number;
  } | null>(null);
  const [shown, setShown] = useState<number | null>(null);
  const [gain, setGain] = useState<{ id: number; amount: number } | null>(null);
  const [bump, setBump] = useState(0);
  const frame = useRef(0);

  const balance =
    override?.balance !== undefined && override !== null
      ? override.balance
      : (overview.data?.coinBalance ?? null);
  const pending = override?.pending ?? overview.data?.pendingCoins ?? 0;
  const hasDolphin = balance !== null;
  const display = shown ?? balance ?? pending;

  const latest = useRef({ display, balance, pending });
  useEffect(() => {
    latest.current = { display, balance, pending };
  });

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const countTo = useCallback((from: number, to: number) => {
    cancelAnimationFrame(frame.current);
    if (reducedMotion() || from === to) {
      setShown(to);
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / 1100);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(from + (to - from) * eased));
      if (p < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, []);

  const celebrate = useCallback<Celebrate>(
    ({ amount, origin, balance: next, pending: nextPending }) => {
      if (amount <= 0) return;
      const {
        display: before,
        balance: current,
        pending: waiting,
      } = latest.current;
      const after =
        next !== undefined && next !== null
          ? next
          : (nextPending ?? before + amount);
      const nextBalance = next === undefined ? current : next;
      const nextWaiting = nextPending ?? waiting;
      setOverride({ balance: nextBalance, pending: nextWaiting });
      // Keep the cached overview in step so every vocabulary page shows the new balance.
      queryClient.setQueryData<VocabOverview>(VOCAB_KEY, (old) =>
        old
          ? { ...old, coinBalance: nextBalance, pendingCoins: nextWaiting }
          : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["student-pond"] });
      // The balance starts counting the moment the server confirms the coins.
      setGain({ id: Date.now(), amount });
      setBump((n) => n + 1);
      countTo(before, after);
      const wallet = walletRef.current;
      const layer = layerRef.current;
      if (!wallet || !layer || reducedMotion()) return;
      const from = origin?.getBoundingClientRect();
      const to = wallet.getBoundingClientRect();
      const sx = toPagePx(
        from ? from.left + from.width / 2 : window.innerWidth / 2,
      );
      const sy = toPagePx(
        from ? from.top + from.height / 2 : window.innerHeight / 2,
      );
      const ex = toPagePx(to.left) + 26;
      const ey = toPagePx(to.top + to.height / 2);
      const count = Math.min(12, Math.max(4, Math.round(amount / 4)));
      for (let i = 0; i < count; i++) {
        const coin = document.createElement("span");
        coin.className = "vocab-coin";
        layer.appendChild(coin);
        const jx = (Math.random() - 0.5) * 90;
        const jy = (Math.random() - 0.5) * 60 - 30;
        const mx = (sx + ex) / 2 + (Math.random() - 0.5) * 120;
        const my = Math.min(sy, ey) - 80 - Math.random() * 80;
        const animation = coin.animate(
          [
            { transform: `translate(${sx}px, ${sy}px) scale(.4)`, opacity: 0 },
            {
              transform: `translate(${sx + jx}px, ${sy + jy}px) scale(1.1)`,
              opacity: 1,
              offset: 0.22,
            },
            {
              transform: `translate(${mx}px, ${my}px) scale(1)`,
              opacity: 1,
              offset: 0.6,
            },
            {
              transform: `translate(${ex}px, ${ey}px) scale(.55)`,
              opacity: 0.9,
            },
          ],
          {
            duration: 900 + i * 70,
            delay: i * 45,
            easing: "cubic-bezier(.5,0,.3,1)",
            fill: "forwards",
          },
        );
        animation.onfinish = () => coin.remove();
        // Paused animations (background tab) must never leave coins on screen.
        window.setTimeout(() => coin.remove(), 2500);
      }
    },
    [countTo, queryClient],
  );

  useEffect(() => {
    if (!gain) return;
    const timer = window.setTimeout(() => setGain(null), 1800);
    return () => window.clearTimeout(timer);
  }, [gain]);

  const value = useMemo(() => celebrate, [celebrate]);
  const loaded = overview.data !== undefined || override !== null;

  return (
    <WalletContext.Provider value={value}>
      <style>{WALLET_CSS}</style>
      {children}
      {createPortal(
        <>
          <div
            ref={layerRef}
            className="pointer-events-none fixed inset-0 z-[70]"
            aria-hidden="true"
          />
          {loaded && (
            <Link
              ref={walletRef}
              to="/student/pond"
              data-vocab-wallet
              aria-live="polite"
              aria-label={
                hasDolphin
                  ? t("wallet.aria", { coins: balance })
                  : t("wallet.pendingAria", { coins: pending })
              }
              className={cn(
                "fixed bottom-[76px] left-4 z-[60] flex w-auto items-center gap-2 rounded-xl border py-1.5 pl-1.5 pr-3 shadow-sm transition-transform hover:-translate-y-0.5 md:bottom-5 md:left-6",
                hasDolphin
                  ? "border-amber-400 bg-amber-300 text-amber-950"
                  : "border-line bg-surface text-ink",
              )}
            >
              <span
                key={bump}
                className={cn(
                  "grid size-8 place-items-center rounded-lg",
                  hasDolphin ? "bg-white/75" : "bg-surface-muted",
                  bump > 0 && "vocab-wallet-bump",
                )}
              >
                <Wallet className="size-4 text-amber-700" aria-hidden />
              </span>
              <span className="leading-tight">
                <span className="block text-[10px] font-bold uppercase tracking-wider opacity-75">
                  {hasDolphin ? t("wallet.label") : t("wallet.pendingLabel")}
                </span>
                <span className="block text-sm font-extrabold tabular-nums sm:text-base">
                  {display.toLocaleString()}{" "}
                  <span className="text-[11px] font-bold">
                    {t("wallet.coins")}
                  </span>
                </span>
              </span>
              {gain && (
                <span
                  key={gain.id}
                  className="vocab-gain absolute -top-7 right-2 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-extrabold text-white shadow-sm"
                >
                  +{gain.amount}
                </span>
              )}
            </Link>
          )}
        </>,
        document.body,
      )}
    </WalletContext.Provider>
  );
}

export const WALLET_CSS = `
.vocab-coin{position:absolute;left:-14px;top:-14px;width:28px;height:28px;border-radius:9999px;
  background:radial-gradient(circle at 35% 30%,#fff7c2 0 18%,#fcd34d 19% 55%,#f59e0b 56% 100%);
  box-shadow:0 0 0 2px #b45309 inset,0 4px 10px rgba(180,83,9,.45);will-change:transform}
.vocab-coin::after{content:"";position:absolute;inset:7px;border-radius:9999px;border:2px solid rgba(180,83,9,.55)}
@keyframes vocab-wallet-bump{0%{transform:scale(1)}30%{transform:scale(1.25) rotate(-8deg)}60%{transform:scale(.95) rotate(4deg)}100%{transform:scale(1)}}
@keyframes vocab-gain{0%{transform:translateY(8px);opacity:0}15%{transform:translateY(0);opacity:1}80%{opacity:1}100%{transform:translateY(-16px);opacity:0}}
.vocab-wallet-bump{animation:vocab-wallet-bump .6s ease-out}
.vocab-gain{animation:vocab-gain 1.8s ease-out forwards}
@media (prefers-reduced-motion: reduce){.vocab-wallet-bump,.vocab-gain{animation:none}}
`;
