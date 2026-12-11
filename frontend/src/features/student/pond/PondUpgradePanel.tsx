import { useEffect, useRef, useState } from "react";
import {
  Check,
  Diamond,
  Gem,
  Hammer,
  Shell,
  ShieldCheck,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { PondDolphin, PondScenery } from "./PondArt";
import { formatKg, STAGE_ORDER, UPGRADES } from "./pondCatalog";
import type {
  PondDolphin as Dolphin,
  PondUpgradeOutcome,
  PondUpgradeRule,
} from "./pondTypes";
import { PondActionError, type PondController } from "./usePond";
import { useBreakthroughAudio } from "./useBreakthroughAudio";
import {
  PondBreakthroughScene,
  isBreakthroughBusy,
  type BreakthroughPhase,
} from "./PondBreakthroughScene";

export function MaterialIcon({
  itemKey,
  className,
}: {
  itemKey: string;
  className?: string;
}) {
  const Icon =
    itemKey === "sea_pearl"
      ? Shell
      : itemKey === "reef_crystal"
        ? Diamond
        : Gem;
  return (
    <Icon
      aria-hidden
      className={cn(
        "h-7 w-7",
        itemKey === "sea_pearl"
          ? "text-sky-300"
          : itemKey === "reef_crystal"
            ? "text-cyan-300"
            : "text-amber-300",
        className,
      )}
    />
  );
}

type PendingAttempt = { requestId: string; expectedLevel: number };
function presentationPause(
  milliseconds: number,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = window.setTimeout(finish, milliseconds);
    signal.addEventListener("abort", finish, { once: true });
  });
}

function readPending(key: string): PendingAttempt | null {
  try {
    const value = JSON.parse(
      sessionStorage.getItem(key) ?? "null",
    ) as PendingAttempt | null;
    return value &&
      typeof value.requestId === "string" &&
      Number.isInteger(value.expectedLevel) &&
      value.expectedLevel >= 1 &&
      value.expectedLevel <= 4
      ? value
      : null;
  } catch {
    return null;
  }
}

export function PondUpgradePanel({
  pond,
  dolphin,
  onShop,
}: {
  pond: PondController;
  dolphin: Dolphin;
  onShop: () => void;
}) {
  const { t } = useTranslation("pond");
  const storageKey = `pond-upgrade:${dolphin.id}`;
  const [attempt, setAttempt] = useState<PendingAttempt | null>(() =>
    pond.mode === "live" ? readPending(storageKey) : null,
  );
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<BreakthroughPhase>("ready");
  const audio = useBreakthroughAudio(phase);
  const [error, setError] = useState("");
  const [result, setResult] = useState<PondUpgradeOutcome | null>(null);
  const [portrait, setPortrait] = useState(dolphin);
  const running = useRef(false);
  const mounted = useRef(true);
  const animation = useRef<AbortController | null>(null);
  const [presentationRule, setPresentationRule] =
    useState<PondUpgradeRule | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      animation.current?.abort();
    };
  }, []);
  const rule = attempt
    ? UPGRADES.find((r) => r.targetLevel === attempt.expectedLevel + 1)
    : pond.state?.nextUpgrade;
  const readyWeight = Boolean(rule && dolphin.weightGrams >= rule.weightGrams);
  const materials =
    rule?.ingredients.map((ingredient) => ({
      ...ingredient,
      owned:
        pond.state?.items.find((i) => i.key === ingredient.itemKey)?.quantity ??
        0,
    })) ?? [];
  const readyMaterials = materials.every((m) => m.owned >= m.quantity);
  const busy = isBreakthroughBusy(phase);
  const close = () => {
    if (busy) return;
    setOpen(false);
    setPhase("ready");
    void audio.pause();
  };

  const perform = async () => {
    if (running.current || !presentationRule) return;
    void audio.arm();
    running.current = true;
    const controller = new AbortController();
    animation.current = controller;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    setPhase(reducedMotion ? "waiting" : "charging");
    setError("");
    const currentAttempt = attempt ?? {
      requestId: crypto.randomUUID(),
      expectedLevel:
        portrait.growthLevel ?? STAGE_ORDER.indexOf(portrait.stage) + 1,
    };
    setAttempt(currentAttempt);
    if (pond.mode === "live") {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(currentAttempt));
      } catch {
        /* The in-memory request id still protects retries. */
      }
    }
    const playSequence = async () => {
      if (reducedMotion) return;
      const steps: [BreakthroughPhase, number][] = [
        ["charging", 1800],
        ["beat1", 1900],
        ["beat2", 1800],
        ["beat3", 1400],
        ["impact", 900],
      ];
      for (const [step, duration] of steps) {
        if (controller.signal.aborted || !mounted.current) break;
        setPhase(step);
        await presentationPause(duration, controller.signal);
      }
      if (mounted.current && !controller.signal.aborted) setPhase("waiting");
    };
    try {
      const [outcome] = await Promise.all([
        pond
          .upgrade(currentAttempt.requestId, currentAttempt.expectedLevel)
          .then((outcome) => {
            if (pond.mode === "live") {
              try {
                sessionStorage.removeItem(storageKey);
              } catch {
                /* Storage is optional. */
              }
            }
            return outcome;
          }),
        playSequence(),
      ]);
      if (!mounted.current) return;
      setResult(outcome);
      if (!reducedMotion && !controller.signal.aborted) {
        setPhase("revealing");
        await presentationPause(1300, controller.signal);
      }
      if (!mounted.current) return;
      setPhase(outcome.success ? "success" : "failure");
      setAttempt(null);
    } catch (e) {
      controller.abort();
      if (!mounted.current) return;
      setError(
        t(`errors.${e instanceof PondActionError ? e.reason : "generic"}`),
      );
      setPhase("error");
      // Keep the same request id after a lost response so retry cannot roll again.
      if (e instanceof PondActionError && e.reason !== "generic") {
        setAttempt(null);
        if (pond.mode === "live") {
          try {
            sessionStorage.removeItem(storageKey);
          } catch {
            /* Storage is optional. */
          }
        }
      }
    } finally {
      running.current = false;
      animation.current = null;
    }
  };

  const show = () => {
    void audio.arm();
    const fromLevel =
      attempt?.expectedLevel ??
      dolphin.growthLevel ??
      STAGE_ORDER.indexOf(dolphin.stage) + 1;
    setPortrait({
      ...dolphin,
      growthLevel: fromLevel,
      stage: STAGE_ORDER[fromLevel - 1],
    });
    setPresentationRule(rule ?? null);
    setResult(null);
    setPhase("ready");
    setOpen(true);
  };
  const completed = phase === "success" || phase === "failure";

  return (
    <>
      <div
        data-pond-forge
        className="rounded-2xl bg-[#0b1d2f] p-4 text-slate-200 sm:p-5"
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center lg:gap-6">
          <div className="relative flex h-40 items-center justify-center overflow-hidden rounded-xl sm:h-48">
            <div className="absolute inset-0 opacity-65">
              <PondScenery background={dolphin.equipment.background} />
            </div>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071421] via-transparent to-[#071421]/30" />
            <PondDolphin
              species={dolphin.species}
              equipment={dolphin.equipment}
              stage={dolphin.stage}
              width={210}
              swim
              mood="happy"
              className="relative h-auto max-w-[68%]"
            />
            <div className="absolute inset-x-3 bottom-2.5 flex items-center justify-center gap-2 text-sm">
              <span className="max-w-[75%] truncate font-semibold text-white">
                {dolphin.name}
              </span>
              <span className="rounded-md bg-amber-400/20 px-1.5 py-0.5 text-xs font-black text-amber-200">
                +{STAGE_ORDER.indexOf(dolphin.stage)}
              </span>
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="m-0 text-base font-bold text-white">
                  {t("upgrade.title")}
                </h2>
                <p className="m-0 mt-0.5 text-xs text-slate-300">
                  {t(rule ? "upgrade.introShort" : "upgrade.maxed")}
                </p>
              </div>
              {rule && (
                <div className="shrink-0 rounded-xl bg-white/10 px-3 py-1.5 text-right">
                  <strong className="block text-xl font-black leading-none tabular-nums text-amber-200">
                    {rule.successPercent}%
                  </strong>
                  <span className="text-[10px] font-medium text-slate-300">
                    {t("upgrade.chance")}
                  </span>
                </div>
              )}
            </div>

            {rule && (
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold",
                    readyWeight
                      ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40"
                      : "bg-white/10 text-slate-200",
                  )}
                >
                  {readyWeight && <Check className="size-3.5" aria-hidden />}
                  {t("upgrade.weight", { kg: formatKg(rule.weightGrams) })}
                </span>
                {materials.map((m) => (
                  <span
                    key={m.itemKey}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold",
                      m.owned >= m.quantity
                        ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40"
                        : "bg-white/10 text-slate-200",
                    )}
                  >
                    <MaterialIcon itemKey={m.itemKey} className="size-4" />
                    <span>
                      {t(`items.${m.itemKey}`, { defaultValue: m.itemKey })}
                    </span>
                    <strong className="tabular-nums text-amber-200">
                      {m.owned}/{m.quantity}
                    </strong>
                  </span>
                ))}
              </div>
            )}

            {rule && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={onShop}
                  className="cursor-pointer rounded-xl px-3 py-2 text-xs font-semibold text-sky-200 transition-colors hover:bg-white/10"
                >
                  {t("upgrade.getMaterials")}
                </button>
                <button
                  type="button"
                  onClick={show}
                  disabled={!attempt && (!readyWeight || !readyMaterials)}
                  className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-amber-300 px-5 text-sm font-bold text-slate-950 transition-all hover:bg-amber-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
                >
                  <Hammer className="size-4" aria-hidden />
                  {t(attempt ? "upgrade.recover" : "upgrade.open")}
                </button>
              </div>
            )}

            <p className="m-0 flex items-center gap-1.5 text-[11px] leading-4 text-slate-300">
              <ShieldCheck
                className="size-3.5 shrink-0 text-emerald-300"
                aria-hidden
              />
              {t("upgrade.failureRuleShort")}
            </p>
          </div>
        </div>
      </div>
      <Modal
        open={open}
        title={t("upgrade.title")}
        size="lg"
        hideHeader
        onClose={busy ? undefined : close}
        closeOnBackdrop={!busy}
        contentClassName="!p-0 !bg-[#071421]"
        dialogClassName="!border-slate-600 !bg-[#071421] !rounded-2xl"
      >
        <div className="bg-[#071421] text-slate-100">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide">
              <Hammer className="h-4 w-4 text-amber-200" aria-hidden />
              {t("upgrade.title")}
            </h2>
            <button
              type="button"
              disabled={busy}
              onClick={close}
              aria-label={t("upgrade.close")}
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-300 hover:bg-white/10 disabled:opacity-30"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
          {presentationRule && (
            <PondBreakthroughScene
              dolphin={portrait}
              phase={phase}
              rule={presentationRule}
              outcome={result}
              audio={audio}
              onSkip={() => {
                animation.current?.abort();
                setPhase("waiting");
              }}
            />
          )}
          {phase === "error" && (
            <p
              role="alert"
              className="px-5 py-2 text-center text-sm leading-5 text-amber-200"
            >
              {error} {attempt && t("upgrade.retryHint")}
            </p>
          )}
          <div
            className={cn(
              "flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-white/10 px-4 py-3",
              (busy || completed) && "opacity-60",
            )}
          >
            {presentationRule?.ingredients.map((m) => (
              <span
                key={m.itemKey}
                className="inline-flex items-center gap-2 text-xs text-slate-200"
              >
                <MaterialIcon itemKey={m.itemKey} className="h-4 w-4" />
                {m.quantity} ×{" "}
                {t(`items.${m.itemKey}`, { defaultValue: m.itemKey })}
              </span>
            ))}
          </div>
          <div className="sticky bottom-0 z-10 flex min-h-[68px] flex-wrap items-center justify-center gap-3 border-t border-white/10 bg-[#071421] px-4 py-3 sm:px-6">
            {completed ? (
              <button
                type="button"
                onClick={close}
                className="min-h-10 rounded-xl bg-amber-200 px-6 text-sm font-semibold text-slate-950 hover:bg-amber-100"
              >
                {t("upgrade.back")}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={close}
                  className="min-h-10 rounded-xl border border-slate-600 px-4 text-sm font-medium text-slate-200 hover:bg-white/5 disabled:opacity-40"
                >
                  {t("upgrade.cancel")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void perform()}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-amber-300 px-6 text-sm font-bold text-slate-950 hover:bg-amber-200 disabled:opacity-60"
                >
                  <Hammer className="h-4 w-4" aria-hidden />
                  {t(
                    busy
                      ? "upgrade.running"
                      : attempt
                        ? "upgrade.retry"
                        : "upgrade.strike",
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
