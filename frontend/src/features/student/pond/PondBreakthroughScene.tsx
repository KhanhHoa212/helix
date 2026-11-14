import type { CSSProperties } from "react";
import { Check, Hammer, LoaderCircle, Volume2, VolumeX } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { PondDolphin, PondScenery } from "./PondArt";
import { STAGE_ORDER } from "./pondCatalog";
import type {
  PondDolphin as Dolphin,
  PondUpgradeOutcome,
  PondUpgradeRule,
} from "./pondTypes";
import type { BreakthroughAudio } from "./useBreakthroughAudio";
import "./pondBreakthrough.css";

export type BreakthroughPhase =
  | "ready"
  | "charging"
  | "beat1"
  | "beat2"
  | "beat3"
  | "impact"
  | "waiting"
  | "revealing"
  | "success"
  | "failure"
  | "error";
export const isBreakthroughBusy = (phase: BreakthroughPhase) =>
  [
    "charging",
    "beat1",
    "beat2",
    "beat3",
    "impact",
    "waiting",
    "revealing",
  ].includes(phase);

const BURST_PARTICLES = Array.from({ length: 28 }, (_, index) => {
  const angle = (index / 28) * Math.PI * 2;
  const distance = 90 + (index % 4) * 32;
  return {
    "--spark-x": `${Math.cos(angle) * distance}px`,
    "--spark-y": `${Math.sin(angle) * distance * 0.7}px`,
    "--spark-delay": `${(index % 5) * 45}ms`,
    "--spark-rotation": `${index * 31}deg`,
  } as CSSProperties;
});

export function PondBreakthroughScene({
  dolphin,
  phase,
  rule,
  outcome,
  onSkip,
  audio,
}: {
  dolphin: Dolphin;
  phase: BreakthroughPhase;
  rule: PondUpgradeRule;
  outcome: PondUpgradeOutcome | null;
  onSkip: () => void;
  audio: BreakthroughAudio;
}) {
  const { t } = useTranslation("pond");
  const busy = isBreakthroughBusy(phase);
  const success = phase === "success";
  const completed = success || phase === "failure";
  const soundOn = audio.enabled && !audio.unavailable;
  const beat =
    phase === "beat1"
      ? 1
      : phase === "beat2"
        ? 2
        : phase === "beat3"
          ? 3
          : ["impact", "waiting", "revealing", "success", "failure"].includes(
                phase,
              )
            ? 3
            : 0;
  const fromLevel =
    outcome?.fromLevel ??
    dolphin.growthLevel ??
    STAGE_ORDER.indexOf(dolphin.stage) + 1;
  const level = success ? outcome!.toLevel : fromLevel;
  const stage = success ? STAGE_ORDER[level - 1] : dolphin.stage;
  const phaseText =
    phase === "charging"
      ? "cinematic.charging"
      : phase.startsWith("beat")
        ? phase === "beat1"
          ? "cinematic.beat1"
          : phase === "beat2"
            ? "cinematic.beat2"
            : "cinematic.beat3"
        : phase === "impact"
          ? "cinematic.impact"
          : phase === "waiting"
            ? "cinematic.waiting"
            : phase === "revealing"
              ? "cinematic.revealing"
              : success
                ? "upgrade.success"
                : phase === "failure"
                  ? "upgrade.failure"
                  : "cinematic.ready";

  return (
    <div className="pond-breakthrough" data-breakthrough-phase={phase}>
      <div className="pond-breakthrough-topline">
        <div>
          <span className="pond-breakthrough-kicker">
            {t("cinematic.target")}
          </span>
          <strong>+{rule.targetLevel - 1}</strong>
          <span className="text-xs text-slate-300">
            {t(`stages.${STAGE_ORDER[rule.targetLevel - 1]}`)}
          </span>
        </div>
        <div className="text-right">
          <strong className="text-2xl font-bold tabular-nums text-amber-200">
            {rule.successPercent}%
          </strong>
          <p className="text-xs text-slate-300">{t("upgrade.chance")}</p>
        </div>
      </div>
      <div
        className={cn(
          "pond-breakthrough-ocean",
          success && "pond-breakthrough-ocean--success",
        )}
      >
        <div className="pond-breakthrough-scenery" aria-hidden>
          <PondScenery background={dolphin.equipment.background} />
        </div>
        <div className="pond-breakthrough-vignette" aria-hidden />
        <div className="pond-breakthrough-shafts" aria-hidden />
        <div className="pond-breakthrough-floor" aria-hidden />
        <div
          className="pond-breakthrough-ring pond-breakthrough-ring--outer"
          aria-hidden
        />
        <div
          className="pond-breakthrough-ring pond-breakthrough-ring--inner"
          aria-hidden
        />
        <div className="pond-breakthrough-ripples" aria-hidden>
          <i />
          <i />
        </div>
        <div
          className="pond-breakthrough-fish-wrap"
          data-breakthrough-dolphin={dolphin.id}
          data-species={dolphin.species}
          data-stage={stage}
        >
          <div className="pond-breakthrough-fish-drift">
            <div className="pond-breakthrough-fish-sway">
              <div
                className="pond-breakthrough-fish"
                style={
                  { "--evolution-scale": success ? 1.12 : 1 } as CSSProperties
                }
              >
                <div
                  className="pond-breakthrough-before"
                  aria-hidden={completed || undefined}
                >
                  <PondDolphin
                    species={dolphin.species}
                    equipment={dolphin.equipment}
                    stage={dolphin.stage}
                    width={350}
                    swim
                    mood="happy"
                    className="h-auto w-full"
                    title={dolphin.name}
                  />
                </div>
                {completed && (
                  <div className="pond-breakthrough-after">
                    <PondDolphin
                      species={dolphin.species}
                      equipment={dolphin.equipment}
                      stage={stage}
                      width={350}
                      swim
                      mood={success ? "excited" : "crying"}
                      className="h-auto w-full"
                      title={dolphin.name}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="pond-breakthrough-energy" aria-hidden>
          <i />
          <i />
          <i />
        </div>
        <div className="pond-breakthrough-bubbles" aria-hidden>
          {Array.from({ length: 12 }, (_, index) => (
            <i
              key={index}
              style={
                {
                  "--bubble-x": `${8 + index * 7.5}%`,
                  "--bubble-delay": `${index * -0.46}s`,
                  "--bubble-size": `${3 + (index % 4) * 2}px`,
                } as CSSProperties
              }
            />
          ))}
        </div>
        <div key={phase} className="pond-breakthrough-beat" aria-hidden>
          {phase.startsWith("beat") && (
            <>
              <span className="pond-breakthrough-beat-ring" />
            </>
          )}
        </div>
        {phase === "impact" && (
          <Hammer className="pond-breakthrough-hammer" aria-hidden />
        )}
        <div className="pond-breakthrough-bloom" aria-hidden />
        {success && (
          <>
            <div className="pond-breakthrough-sparks" aria-hidden>
              {BURST_PARTICLES.map((style, index) => (
                <i key={index} style={style} />
              ))}
            </div>
            <div className="pond-breakthrough-fireworks" aria-hidden>
              {[
                { left: "18%", top: "25%", delay: "850ms", color: "#f8dc84" },
                { left: "81%", top: "30%", delay: "1400ms", color: "#8ceaf2" },
                { left: "56%", top: "15%", delay: "1950ms", color: "#dec4ff" },
              ].map((burst, index) => (
                <span
                  key={index}
                  className="pond-breakthrough-firework"
                  style={
                    {
                      left: burst.left,
                      top: burst.top,
                      "--burst-delay": burst.delay,
                      "--burst-color": burst.color,
                    } as CSSProperties
                  }
                >
                  {Array.from({ length: 18 }, (_, ray) => {
                    const angle = (ray / 18) * Math.PI * 2;
                    return (
                      <i
                        key={ray}
                        style={
                          {
                            "--burst-x": `${Math.cos(angle) * 65}px`,
                            "--burst-y": `${Math.sin(angle) * 65}px`,
                          } as CSSProperties
                        }
                      />
                    );
                  })}
                </span>
              ))}
            </div>
          </>
        )}
        <div className="pond-breakthrough-fish-caption">
          <span>{dolphin.name}</span>
          <strong className={success ? "text-amber-200" : "text-sky-200"}>
            +{level - 1}
          </strong>
        </div>
        <div className="pond-breakthrough-controls">
          <button
            type="button"
            aria-pressed={soundOn}
            aria-label={t(soundOn ? "cinematic.mute" : "cinematic.unmute")}
            onClick={() => void audio.toggle()}
            className="pond-breakthrough-sound"
          >
            {soundOn ? (
              <Volume2 className="h-4 w-4" aria-hidden />
            ) : (
              <VolumeX className="h-4 w-4" aria-hidden />
            )}
            <span>
              {t(soundOn ? "cinematic.soundOn" : "cinematic.soundOff")}
            </span>
          </button>
          {busy && phase !== "waiting" && (
            <button
              type="button"
              onClick={onSkip}
              className="pond-breakthrough-skip"
            >
              {t("cinematic.skip")}
            </button>
          )}
        </div>
      </div>
      <div
        className="pond-breakthrough-timeline"
        aria-label={t("cinematic.sequence")}
      >
        {(
          [
            "cinematic.gather",
            "cinematic.resonate",
            "cinematic.transform",
          ] as const
        ).map((key, index) => (
          <span
            key={key}
            className={cn(
              "pond-breakthrough-step",
              (beat > index || success) && "pond-breakthrough-step--active",
            )}
          >
            <i>
              {success ? (
                <Check className="h-3 w-3" aria-hidden />
              ) : (
                <span className="pond-breakthrough-step-light" aria-hidden />
              )}
            </i>
            {t(key)}
          </span>
        ))}
      </div>
      <div
        role="status"
        aria-live="polite"
        className="pond-breakthrough-status"
      >
        <p
          role={success || phase === "failure" ? "heading" : undefined}
          aria-level={success || phase === "failure" ? 3 : undefined}
          className={cn(
            "flex items-center justify-center gap-2 font-bold",
            success ? "text-amber-200" : "text-slate-100",
            (success || phase === "failure") && "text-xl sm:text-2xl",
          )}
        >
          {phase === "waiting" && (
            <LoaderCircle
              className="h-4 w-4 motion-safe:animate-spin"
              aria-hidden
            />
          )}
          {t(phaseText)}
        </p>
        {audio.unavailable && (
          <p className="mb-1 text-xs text-amber-200">
            {t("cinematic.soundUnavailable")}
          </p>
        )}
        <p className="mt-1 text-xs leading-5 text-slate-300">
          {t(
            success
              ? "cinematic.successBody"
              : phase === "failure"
                ? "upgrade.failureRule"
                : busy
                  ? "cinematic.runningHint"
                  : "cinematic.readyHint",
          )}
        </p>
      </div>
    </div>
  );
}
