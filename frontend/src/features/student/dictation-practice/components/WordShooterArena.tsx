import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "@/shared/i18n";
import {
  Eye,
  Flag,
  Heart,
  Infinity as InfinityIcon,
  Music,
  Pause,
  Play,
  Shuffle,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useAiSpeech } from "@/features/student/ai-practice/hooks/useAiSpeech";
import type {
  DictationPlayStyle,
  PracticeItem,
  SubmitDictationItemInput,
} from "../types";
import { gameSfx, isSfxMuted, setSfxMuted } from "../utils/gameSfx";
import {
  extractWordShooterTargets,
  generateMeteorChoices,
  shuffleTargets,
  type MeteorChoiceOption,
  type ShooterPace,
  type ShooterSubMode,
  type WordShooterTarget,
} from "../utils/wordShooterTargets";
import {
  canAcceptArenaInput,
  resolveRoundOutcome,
} from "../utils/roundLifecycle";
import {
  getRainPaceProfile,
  pickLowestActiveCard,
  pickPopupSafeSpot,
  pickRainSpawnSlot,
} from "../utils/rainLaneScheduler";

interface FallingWordEntity {
  uid: string;
  target: WordShooterTarget;
  xPct: number;
  yPct: number;
  speedMultiplier: number;
  typedCount: number;
  variant: "emerald" | "violet" | "amber";
  wrongFlashAt: number;
  choices?: MeteorChoiceOption[];
}

interface LaserBeam {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  bornAt: number;
}

interface MeaningBurstPopup {
  id: string;
  xPct: number;
  yPct: number;
  word: string;
  icon: string;
  ipa?: string;
  meaningVi: string;
  xpDelta: number;
  isHit: boolean;
  bornAt: number;
}

interface ExplosionParticle {
  id: string;
  xPct: number;
  yPct: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  bornAt: number;
}

type PhinCheerKey =
  | "dictation.arena.phinCheerCombo3"
  | "dictation.arena.phinCheerCombo5"
  | "dictation.arena.phinCheerCombo8"
  | "dictation.arena.phinCheerCombo10";

interface PhinCheerState {
  combo: number;
  messageKey: PhinCheerKey;
  bornAt: number;
}

interface SimState {
  active: FallingWordEntity[];
  lockedUid: string | null;
  lasers: LaserBeam[];
  popups: MeaningBurstPopup[];
  lastFeedback: MeaningBurstPopup | null;
  particles: ExplosionParticle[];
  queueIdx: number;
  lastSpawnAt: number;
  lastLaneX: number | null;
  hits: number;
  misses: number;
  hearts: number;
  combo: number;
  maxCombo: number;
  scoreXp: number;
  hintsUsed: number;
  turretAngleDeg: number;
  turretFlashAt: number;
  damageFlashAt: number;
  itemHits: Map<number, number>;
  itemMisses: Map<number, number>;
  finished: boolean;
  phinCheer: PhinCheerState | null;
}

interface FrameSnapshot {
  active: FallingWordEntity[];
  lockedUid: string | null;
  lasers: LaserBeam[];
  popups: MeaningBurstPopup[];
  lastFeedback: MeaningBurstPopup | null;
  particles: ExplosionParticle[];
  progressIndex: number;
  totalTargets: number;
  hearts: number;
  combo: number;
  scoreXp: number;
  turretAngleDeg: number;
  turretFlashAt: number;
  damageFlashAt: number;
  phinCheer: PhinCheerState | null;
}

interface WordShooterArenaProps {
  deckTitle: string;
  items: PracticeItem[];
  subMode: ShooterSubMode;
  pace: ShooterPace;
  playStyle: DictationPlayStyle;
  targetCount?: number;
  isShuffled?: boolean;
  onExit: () => void;
  onReshuffle?: () => void;
  onCompleteRound: (payload: {
    durationSeconds: number;
    hintsUsedCount: number;
    heartsRemaining: number;
    isCompleted: boolean;
    items: SubmitDictationItemInput[];
  }) => void;
}

const MAX_HEARTS = 5;
const FLOOR_Y_PCT = 85;

function createInitialSim(totalTargets: number): SimState {
  return {
    active: [],
    lockedUid: null,
    lasers: [],
    popups: [],
    lastFeedback: null,
    particles: [],
    queueIdx: 0,
    lastSpawnAt: 0,
    lastLaneX: null,
    hits: 0,
    misses: 0,
    hearts: MAX_HEARTS,
    combo: 0,
    maxCombo: 0,
    scoreXp: 0,
    hintsUsed: 0,
    turretAngleDeg: 0,
    turretFlashAt: 0,
    damageFlashAt: 0,
    itemHits: new Map(),
    itemMisses: new Map(),
    finished: totalTargets === 0,
    phinCheer: null,
  };
}

function makeSnapshot(sim: SimState, totalTargets: number): FrameSnapshot {
  return {
    active: sim.active.map((w) => ({ ...w })),
    lockedUid: sim.lockedUid,
    lasers: [...sim.lasers],
    popups: [...sim.popups],
    lastFeedback: sim.lastFeedback,
    particles: [...sim.particles],
    progressIndex: Math.min(totalTargets, sim.hits + sim.misses),
    totalTargets,
    hearts: sim.hearts,
    combo: sim.combo,
    scoreXp: sim.scoreXp,
    turretAngleDeg: sim.turretAngleDeg,
    turretFlashAt: sim.turretFlashAt,
    damageFlashAt: sim.damageFlashAt,
    phinCheer: sim.phinCheer,
  };
}

function recordPopupFeedback(
  sim: SimState,
  target: WordShooterTarget,
  xpDelta: number,
  isHit: boolean,
  originX: number,
  originY: number,
  now: number,
): void {
  const safeSpot = pickPopupSafeSpot({
    originX,
    originY,
    activeCards: sim.active,
  });
  const entry: MeaningBurstPopup = {
    id: `${isHit ? "hit" : "miss"}-${target.id}-${now}`,
    xPct: safeSpot.xPct,
    yPct: safeSpot.yPct,
    word: target.word,
    icon: target.icon,
    ipa: target.ipa,
    meaningVi: target.meaningVi,
    xpDelta,
    isHit,
    bornAt: now,
  };
  sim.popups.push(entry);
  sim.lastFeedback = entry;
}

function checkPhinComboCheer(sim: SimState, now: number): void {
  if (sim.combo === 3) {
    sim.phinCheer = {
      combo: 3,
      messageKey: "dictation.arena.phinCheerCombo3",
      bornAt: now,
    };
    gameSfx.playPhinCheer();
  } else if (sim.combo === 5) {
    sim.phinCheer = {
      combo: 5,
      messageKey: "dictation.arena.phinCheerCombo5",
      bornAt: now,
    };
    gameSfx.playPhinCheer();
  } else if (sim.combo === 8) {
    sim.phinCheer = {
      combo: 8,
      messageKey: "dictation.arena.phinCheerCombo8",
      bornAt: now,
    };
    gameSfx.playPhinCheer();
  } else if (sim.combo === 10 || (sim.combo > 10 && sim.combo % 5 === 0)) {
    sim.phinCheer = {
      combo: sim.combo,
      messageKey: "dictation.arena.phinCheerCombo10",
      bornAt: now,
    };
    gameSfx.playPhinCheer();
  }
}

export function WordShooterArena({
  deckTitle,
  items,
  subMode,
  pace,
  playStyle,
  targetCount,
  isShuffled = true,
  onExit,
  onReshuffle,
  onCompleteRound,
}: WordShooterArenaProps) {
  const { t } = useTranslation();
  const { speak, stop } = useAiSpeech();
  const [activePressedKey, setActivePressedKey] = useState<
    "1" | "2" | "3" | "4" | null
  >(null);

  const rawTargets = useMemo(() => {
    const list = extractWordShooterTargets(items);
    return isShuffled ? shuffleTargets(list) : list;
  }, [items, isShuffled]);
  const targets = useMemo(() => {
    if (targetCount && targetCount > 0) {
      return rawTargets.slice(0, targetCount);
    }
    return rawTargets;
  }, [rawTargets, targetCount]);
  const cfg = useMemo(() => getRainPaceProfile(pace, subMode), [pace, subMode]);

  const [isPaused, setIsPaused] = useState(false);
  const [isRoundFinished, setIsRoundFinished] = useState(
    () => targets.length === 0,
  );
  const [sfxMuted, setLocalSfxMuted] = useState(() => isSfxMuted());
  const [nowClock, setNowClock] = useState(() => 0);

  const simRef = useRef<SimState>(createInitialSim(targets.length));
  const startedAtRef = useRef<number>(0);
  const lastFrameAtRef = useRef<number>(0);
  const pausedRef = useRef<boolean>(false);
  const roundCompletedRef = useRef<boolean>(targets.length === 0);

  // Keep latest callbacks/inputs in refs so parent re-renders (e.g. submitAttempt
  // state updates) never re-trigger the animation loop and restart the round.
  const onCompleteRoundRef = useRef(onCompleteRound);
  const itemsRef = useRef(items);
  const targetsRef = useRef(targets);
  const playStyleRef = useRef(playStyle);

  const [frame, setFrame] = useState<FrameSnapshot>(() =>
    makeSnapshot(createInitialSim(targets.length), targets.length),
  );

  // Clean up audio on unmount
  useEffect(() => {
    startedAtRef.current = Date.now();
    return () => {
      stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore cancellation errors
        }
      }
    };
  }, [stop]);

  const speakTargetWord = useCallback(
    (word: string, voiceName: string) => {
      if (roundCompletedRef.current || simRef.current.finished) return;
      if (subMode === "sound") {
        gameSfx.playTargetChime();
      }
      void speak(word, { voiceName, rate: "-12%" });
    },
    [speak, subMode],
  );
  const speakTargetWordRef = useRef(speakTargetWord);
  useEffect(() => {
    onCompleteRoundRef.current = onCompleteRound;
    itemsRef.current = items;
    targetsRef.current = targets;
    playStyleRef.current = playStyle;
    speakTargetWordRef.current = speakTargetWord;
  }, [items, onCompleteRound, playStyle, speakTargetWord, targets]);

  const finishRound = useCallback(
    (isCompleted: boolean) => {
      const sim = simRef.current;
      if (sim.finished || roundCompletedRef.current) return;
      roundCompletedRef.current = true;
      sim.finished = true;
      sim.active = [];
      sim.lockedUid = null;
      sim.lasers = [];
      sim.popups = [];
      sim.lastFeedback = null;
      sim.phinCheer = null;
      pausedRef.current = false;
      setIsPaused(false);
      setIsRoundFinished(true);
      stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore cancellation errors
        }
      }

      if (isCompleted) {
        gameSfx.playVictoryFanfare();
      } else {
        gameSfx.playDefeatJingle();
      }

      const currentTargets = targetsRef.current;
      const currentItems = itemsRef.current;
      const currentPlayStyle = playStyleRef.current;

      const playedItemIds = new Set(currentTargets.map((t) => t.sourceItemId));
      const playedItems =
        playedItemIds.size > 0
          ? currentItems.filter((item) => playedItemIds.has(item.id))
          : currentItems;

      const itemResults: SubmitDictationItemInput[] = playedItems.map(
        (item) => {
          const hitCount = sim.itemHits.get(item.id) ?? 0;
          const missCount = sim.itemMisses.get(item.id) ?? 0;
          const isCorrect = hitCount > 0 && missCount === 0;
          return {
            itemId: item.id,
            submittedText: isCorrect ? item.englishText : "",
            usedHint: sim.hintsUsed > 0,
            usedSpeedBonus: sim.combo >= 3,
          };
        },
      );

      const elapsedSec = Math.max(
        1,
        Math.round((Date.now() - startedAtRef.current) / 1000),
      );

      setFrame(makeSnapshot(sim, currentTargets.length));
      onCompleteRoundRef.current({
        durationSeconds: elapsedSec,
        hintsUsedCount: sim.hintsUsed,
        heartsRemaining:
          currentPlayStyle === "Challenge" ? sim.hearts : MAX_HEARTS,
        isCompleted,
        items: itemResults,
      });
    },
    [stop],
  );

  const spawnNextTarget = useCallback(
    (now: number) => {
      const sim = simRef.current;
      const currentTargets = targetsRef.current;
      if (sim.finished || roundCompletedRef.current) return;
      if (sim.queueIdx >= currentTargets.length) return;
      if (sim.active.length >= cfg.maxConcurrent) return;

      const nextTarget = currentTargets[sim.queueIdx];
      const placement = pickRainSpawnSlot({
        subMode,
        pace,
        queueIdx: sim.queueIdx,
        activeCards: sim.active,
        lastLaneX: sim.lastLaneX,
      });
      if (!placement) return;

      const hadActiveBefore = sim.active.length > 0;
      const variants = ["emerald", "violet", "amber"] as const;
      const entity: FallingWordEntity = {
        uid: `${nextTarget.id}-${sim.queueIdx}`,
        target: nextTarget,
        xPct: placement.xPct,
        yPct: placement.yPct,
        speedMultiplier: placement.speedMultiplier,
        typedCount: 0,
        variant:
          subMode === "sound"
            ? "amber"
            : subMode === "meaning"
              ? "emerald"
              : subMode === "meteor"
                ? "amber"
                : variants[sim.queueIdx % 2],
        wrongFlashAt: 0,
        choices:
          subMode === "meteor"
            ? generateMeteorChoices(nextTarget.word, currentTargets)
            : undefined,
      };

      sim.active.push(entity);
      sim.queueIdx += 1;
      sim.lastSpawnAt = now;
      sim.lastLaneX = placement.xPct;

      // Mode 1 (Sound Shooter): speak only when this drop becomes the immediate focus,
      // so staggered raindrops never talk over one another.
      if (subMode === "sound" && !hadActiveBefore) {
        speakTargetWordRef.current(nextTarget.word, nextTarget.voiceName);
      }
    },
    [cfg.maxConcurrent, pace, subMode],
  );

  // Main 60FPS Arcade Loop
  useEffect(() => {
    pausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    if (roundCompletedRef.current || targets.length === 0) {
      return;
    }

    simRef.current = createInitialSim(targets.length);
    lastFrameAtRef.current = performance.now();

    let rafId = 0;

    const tick = (now: number) => {
      const sim = simRef.current;
      if (sim.finished || roundCompletedRef.current) return;

      const rawDtSec = (now - lastFrameAtRef.current) / 1000;
      lastFrameAtRef.current = now;
      const dtSec = pausedRef.current ? 0 : Math.min(rawDtSec, 0.08);

      if (!pausedRef.current) {
        // Spawn initial or queued words
        if (
          sim.queueIdx < targets.length &&
          (sim.active.length === 0 ||
            (sim.active.length < cfg.maxConcurrent &&
              now - sim.lastSpawnAt >= cfg.spawnIntervalMs))
        ) {
          spawnNextTarget(now);
        }

        // Advance falling Y coordinates & check floor hits
        const remaining: FallingWordEntity[] = [];
        let missedLowestCard = false;
        for (const wordObj of sim.active) {
          wordObj.yPct += cfg.speedPerSec * wordObj.speedMultiplier * dtSec;
          if (wordObj.yPct >= FLOOR_Y_PCT) {
            missedLowestCard = true;
            sim.misses += 1;
            sim.combo = 0;
            sim.phinCheer = null;
            sim.damageFlashAt = now;
            if (sim.lockedUid === wordObj.uid) {
              sim.lockedUid = null;
            }
            const prevMiss =
              sim.itemMisses.get(wordObj.target.sourceItemId) ?? 0;
            sim.itemMisses.set(wordObj.target.sourceItemId, prevMiss + 1);

            if (playStyle === "Challenge") {
              sim.hearts = Math.max(0, sim.hearts - 1);
            }
            if (playStyle !== "Challenge" || sim.hearts > 0) {
              gameSfx.playErrorBuzz();
            }

            recordPopupFeedback(
              sim,
              wordObj.target,
              0,
              false,
              wordObj.xPct,
              FLOOR_Y_PCT - 10,
              now,
            );
          } else {
            remaining.push(wordObj);
          }
        }
        sim.active = remaining;

        if (
          missedLowestCard &&
          subMode === "sound" &&
          (playStyle !== "Challenge" || sim.hearts > 0)
        ) {
          const nextAudioTarget = pickLowestActiveCard(sim.active);
          if (nextAudioTarget) {
            speakTargetWordRef.current(
              nextAudioTarget.target.word,
              nextAudioTarget.target.voiceName,
            );
          }
        }

        // Expire transient laser beams, particles & floating XP/review feedback
        sim.lasers = sim.lasers.filter((l) => now - l.bornAt < 180);
        sim.popups = sim.popups.filter((p) => now - p.bornAt < 750);
        if (sim.lastFeedback && now - sim.lastFeedback.bornAt > 2600) {
          sim.lastFeedback = null;
        }
        sim.particles = sim.particles.filter((p) => now - p.bornAt < 550);
        if (sim.phinCheer && now - sim.phinCheer.bornAt > 2800) {
          sim.phinCheer = null;
        }
        for (const p of sim.particles) {
          p.xPct += p.vx * dtSec;
          p.yPct += p.vy * dtSec;
          p.vy += 16 * dtSec;
        }

        const outcome = resolveRoundOutcome(
          {
            queueIdx: sim.queueIdx,
            activeCount: sim.active.length,
            hits: sim.hits,
            misses: sim.misses,
            hearts: sim.hearts,
            finished: sim.finished,
          },
          targets.length,
          playStyle,
        );
        if (outcome === "lost") {
          finishRound(false);
          return;
        }
        if (outcome === "won") {
          finishRound(true);
          return;
        }
      }

      setNowClock(now);
      setFrame(makeSnapshot(sim, targets.length));
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    cfg.maxConcurrent,
    cfg.spawnIntervalMs,
    cfg.speedPerSec,
    finishRound,
    playStyle,
    spawnNextTarget,
    subMode,
    targets.length,
  ]);

  // Helper to apply 1 typed character (from physical keyboard or hint booster)
  const handleShootCharacter = useCallback(
    (charLower: string) => {
      const sim = simRef.current;
      if (
        roundCompletedRef.current ||
        !canAcceptArenaInput({
          finished: sim.finished,
          paused: pausedRef.current,
          activeCount: sim.active.length,
        })
      ) {
        return;
      }

      const now = performance.now();
      let locked = sim.active.find((w) => w.uid === sim.lockedUid) ?? null;

      // Auto-lock lowest falling word matching the first character
      if (!locked) {
        const candidates = sim.active
          .filter((w) => w.target.cleanKey.startsWith(charLower))
          .sort((a, b) => b.yPct - a.yPct);
        locked = candidates[0] ?? null;
        if (locked) {
          sim.lockedUid = locked.uid;
        }
      }

      if (!locked) {
        sim.turretFlashAt = now;
        return;
      }

      const expectedChar = locked.target.cleanKey[locked.typedCount];
      if (charLower !== expectedChar) {
        locked.wrongFlashAt = now;
        sim.turretFlashAt = now;
        return;
      }

      // Valid shot! Aim turret & spawn laser beam
      const dx = locked.xPct - 50;
      const dy = 88 - locked.yPct;
      sim.turretAngleDeg = Math.round((Math.atan2(dx, dy) * 180) / Math.PI);
      locked.typedCount += 1;

      sim.lasers.push({
        id: `laser-${now}-${locked.typedCount}`,
        fromX: 50,
        fromY: 88,
        toX: locked.xPct,
        toY: locked.yPct + 2,
        bornAt: now,
      });

      gameSfx.playLaserShot(locked.typedCount);

      // Word completely destroyed!
      if (locked.typedCount >= locked.target.cleanKey.length) {
        sim.active = sim.active.filter((w) => w.uid !== locked.uid);
        sim.lockedUid = null;
        sim.hits += 1;
        sim.combo += 1;
        sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
        checkPhinComboCheer(sim, now);
        const xpGain = 20 + Math.min(sim.combo * 3, 25);
        sim.scoreXp += xpGain;

        const prevHits = sim.itemHits.get(locked.target.sourceItemId) ?? 0;
        sim.itemHits.set(locked.target.sourceItemId, prevHits + 1);

        gameSfx.playWordExplosion(sim.combo);

        // Spawn sparkling burst particles around destroyed capsule
        const sparkColors = [
          "#fde047",
          "#38bdf8",
          "#4ade80",
          "#f472b6",
          "#fb923c",
        ];
        for (let i = 0; i < 14; i += 1) {
          const angle = (i / 14) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
          const speed = 20 + Math.random() * 24;
          sim.particles.push({
            id: `spark-${now}-${i}`,
            xPct: locked.xPct,
            yPct: locked.yPct,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            color: sparkColors[i % sparkColors.length],
            size: 0.9 + Math.random() * 0.9,
            bornAt: now,
          });
        }

        const outcome = resolveRoundOutcome(
          {
            queueIdx: sim.queueIdx,
            activeCount: sim.active.length,
            hits: sim.hits,
            misses: sim.misses,
            hearts: sim.hearts,
            finished: sim.finished,
          },
          targets.length,
          playStyle,
        );

        recordPopupFeedback(
          sim,
          locked.target,
          xpGain,
          true,
          locked.xPct,
          locked.yPct,
          now,
        );

        // Only speak target word if this is not the final completion to avoid leaking speech into victory modal
        if (outcome === null) {
          if (subMode === "meaning" || subMode === "word") {
            speakTargetWord(locked.target.word, locked.target.voiceName);
          } else if (subMode === "sound") {
            const nextAudioTarget = pickLowestActiveCard(sim.active);
            if (nextAudioTarget) {
              speakTargetWord(
                nextAudioTarget.target.word,
                nextAudioTarget.target.voiceName,
              );
            }
          }
        }

        if (outcome === "won") {
          finishRound(true);
          return;
        }
      }

      setFrame(makeSnapshot(sim, targets.length));
    },
    [finishRound, playStyle, speakTargetWord, subMode, targets.length],
  );

  const handlePeekNextLetter = useCallback(() => {
    const sim = simRef.current;
    if (
      roundCompletedRef.current ||
      !canAcceptArenaInput({
        finished: sim.finished,
        paused: pausedRef.current,
        activeCount: sim.active.length,
      })
    ) {
      return;
    }

    const targetEntity =
      sim.active.find((w) => w.uid === sim.lockedUid) ??
      [...sim.active].sort((a, b) => b.yPct - a.yPct)[0];
    if (!targetEntity) return;

    const nextChar = targetEntity.target.cleanKey[targetEntity.typedCount];
    if (!nextChar) return;
    sim.hintsUsed += 1;
    handleShootCharacter(nextChar);
  }, [handleShootCharacter]);

  const handleReplayActiveAudio = useCallback(() => {
    const sim = simRef.current;
    if (roundCompletedRef.current || sim.finished || sim.active.length === 0) {
      return;
    }
    const targetEntity =
      sim.active.find((w) => w.uid === sim.lockedUid) ??
      [...sim.active].sort((a, b) => b.yPct - a.yPct)[0];
    if (targetEntity) {
      speakTargetWord(targetEntity.target.word, targetEntity.target.voiceName);
    }
  }, [speakTargetWord]);

  const handleSelectMeteorChoice = useCallback(
    (choiceKey: "1" | "2" | "3" | "4") => {
      const sim = simRef.current;
      if (
        roundCompletedRef.current ||
        !canAcceptArenaInput({
          finished: sim.finished,
          paused: pausedRef.current,
          activeCount: sim.active.length,
        })
      ) {
        return;
      }
      setActivePressedKey(choiceKey);
      setTimeout(() => setActivePressedKey(null), 180);
      const meteor = pickLowestActiveCard(sim.active);
      if (!meteor || !meteor.choices) return;

      const chosen = meteor.choices.find((c) => c.key === choiceKey);
      if (!chosen) return;

      const now = performance.now();
      if (chosen.isCorrect) {
        const dx = meteor.xPct - 50;
        const dy = 88 - meteor.yPct;
        sim.turretAngleDeg = Math.round((Math.atan2(dx, dy) * 180) / Math.PI);
        sim.turretFlashAt = now;
        sim.lasers.push({
          id: `meteor-laser-${now}`,
          fromX: 50,
          fromY: 88,
          toX: meteor.xPct,
          toY: meteor.yPct + 4,
          bornAt: now,
        });

        sim.active = sim.active.filter((w) => w.uid !== meteor.uid);
        sim.lockedUid = null;
        sim.hits += 1;
        sim.combo += 1;
        sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
        checkPhinComboCheer(sim, now);
        const xpGain = 25 + Math.min(sim.combo * 4, 30);
        sim.scoreXp += xpGain;

        const prevHits = sim.itemHits.get(meteor.target.sourceItemId) ?? 0;
        sim.itemHits.set(meteor.target.sourceItemId, prevHits + 1);

        gameSfx.playWordExplosion(sim.combo);

        const sparkColors = [
          "#fde047",
          "#f97316",
          "#ef4444",
          "#38bdf8",
          "#ec4899",
        ];
        for (let i = 0; i < 20; i += 1) {
          const angle = (i / 20) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
          const speed = 25 + Math.random() * 30;
          sim.particles.push({
            id: `spark-meteor-${now}-${i}`,
            xPct: meteor.xPct,
            yPct: meteor.yPct,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            color: sparkColors[i % sparkColors.length],
            size: 1.2 + Math.random() * 1.2,
            bornAt: now,
          });
        }

        const outcome = resolveRoundOutcome(
          {
            queueIdx: sim.queueIdx,
            activeCount: sim.active.length,
            hits: sim.hits,
            misses: sim.misses,
            hearts: sim.hearts,
            finished: sim.finished,
          },
          targets.length,
          playStyle,
        );

        recordPopupFeedback(
          sim,
          meteor.target,
          xpGain,
          true,
          meteor.xPct,
          meteor.yPct,
          now,
        );

        if (outcome === null) {
          speakTargetWord(meteor.target.word, meteor.target.voiceName);
        }

        if (outcome === "won") {
          finishRound(true);
          return;
        }
      } else {
        meteor.wrongFlashAt = now;
        sim.damageFlashAt = now;
        if (playStyle === "Challenge") {
          sim.hearts = Math.max(0, sim.hearts - 1);
        }
        sim.combo = 0;
        if (playStyle !== "Challenge" || sim.hearts > 0) {
          gameSfx.playErrorBuzz();
        }
        const outcome = resolveRoundOutcome(
          {
            queueIdx: sim.queueIdx,
            activeCount: sim.active.length,
            hits: sim.hits,
            misses: sim.misses,
            hearts: sim.hearts,
            finished: sim.finished,
          },
          targets.length,
          playStyle,
        );
        if (outcome === "lost") {
          finishRound(false);
          return;
        }
      }
      setFrame(makeSnapshot(sim, targets.length));
    },
    [finishRound, playStyle, speakTargetWord, targets.length],
  );

  // Global physical keyboard capture (no need to click an input box!)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isRoundFinished || roundCompletedRef.current || simRef.current.finished) {
        return;
      }
      const targetEl = event.target as HTMLElement | null;
      if (
        targetEl &&
        (targetEl.tagName === "INPUT" ||
          targetEl.tagName === "TEXTAREA" ||
          targetEl.tagName === "SELECT" ||
          targetEl.isContentEditable)
      ) {
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey) return;

      if (event.key === " " || event.code === "Space") {
        event.preventDefault();
        handleReplayActiveAudio();
        return;
      }

      if (event.key === "Tab") {
        event.preventDefault();
        handlePeekNextLetter();
        return;
      }

      if (event.key === "Escape") {
        simRef.current.lockedUid = null;
        return;
      }

      if (event.key.toLowerCase() === "p" && isPaused) {
        setIsPaused(false);
        return;
      }

      if (subMode === "meteor") {
        const isNum1 = event.key === "1" || event.code === "Numpad1";
        const isNum2 = event.key === "2" || event.code === "Numpad2";
        const isNum3 = event.key === "3" || event.code === "Numpad3";
        const isNum4 = event.key === "4" || event.code === "Numpad4";
        if (isNum1 || isNum2 || isNum3 || isNum4) {
          event.preventDefault();
          const mappedKey: "1" | "2" | "3" | "4" = isNum1
            ? "1"
            : isNum2
              ? "2"
              : isNum3
                ? "3"
                : "4";
          handleSelectMeteorChoice(mappedKey);
          return;
        }
      }

      if (/^[a-z0-9]$/i.test(event.key)) {
        event.preventDefault();
        handleShootCharacter(event.key.toLowerCase());
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    handlePeekNextLetter,
    handleReplayActiveAudio,
    handleSelectMeteorChoice,
    handleShootCharacter,
    isPaused,
    isRoundFinished,
    subMode,
  ]);

  const toggleMute = () => {
    const next = !sfxMuted;
    setLocalSfxMuted(next);
    setSfxMuted(next);
  };

  // Deep-ocean HELIX stage backdrops keeping high contrast for arcade targets.
  const stageBackdropClass =
    subMode === "sound"
      ? "from-[#0c2d48] via-[#133b5c] to-[#082032] border-amber-400/45"
      : subMode === "meaning"
        ? "from-[#082e4f] via-[#0b466b] to-[#062238] border-sky-400/45"
        : "from-[#07213a] via-[#0b3860] to-[#051629] border-brand-400/50";

  const lockedTarget = frame.active.find((w) => w.uid === frame.lockedUid);
  const priorityMeteor =
    subMode === "meteor" ? pickLowestActiveCard(frame.active) : null;
  const prioritySoundCard =
    subMode === "sound"
      ? (lockedTarget ?? pickLowestActiveCard(frame.active))
      : null;
  const damageFlashing =
    frame.damageFlashAt > 0 && nowClock - frame.damageFlashAt < 260;

  return (
    <div
      onPointerDown={() => gameSfx.warmup()}
      className={`relative overflow-hidden rounded-[22px] border-2 bg-gradient-to-b shadow-[0_14px_34px_rgb(8,46,79,0.22)] select-none transition-transform ${stageBackdropClass} ${
        damageFlashing ? "ring-4 ring-rose-500/80" : ""
      }`}
      style={{ minHeight: "560px" }}
    >
      {/* Decorative Starfield */}
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            "radial-gradient(1.5px 1.5px at 14% 22%, #fff 100%, transparent), radial-gradient(1.5px 1.5px at 38% 12%, #fef08a 100%, transparent), radial-gradient(1px 1px at 66% 28%, #fff 100%, transparent), radial-gradient(2px 2px at 84% 44%, #93c5fd 100%, transparent), radial-gradient(1.5px 1.5px at 24% 64%, #fff 100%, transparent), radial-gradient(1px 1px at 74% 72%, #fde68a 100%, transparent)",
        }}
        aria-hidden="true"
      />

      {/* Top HUD Ribbon (Score, Milestone Flag, Hearts) */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 pt-4">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/75 border border-white/15 px-3 py-1.5 text-xs font-black text-amber-300 backdrop-blur-sm">
            <Trophy size={14} className="text-amber-400" />
            <span className="tabular-nums">{frame.scoreXp}</span>
          </div>
          {frame.combo >= 2 && (
            <div className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-500 to-rose-500 px-3 py-1 text-xs font-black text-white shadow-md animate-pulse">
              <Sparkles size={12} />
              <span>{frame.combo}x COMBO</span>
            </div>
          )}
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/75 border border-white/15 px-3.5 py-1.5 text-xs font-bold text-white backdrop-blur-sm">
          <Flag size={13} className="text-emerald-400" />
          <span>
            {t("dictation.shooter.milestoneProgress", {
              current: frame.progressIndex,
              total: frame.totalTargets,
            })}
          </span>
          <span className="text-slate-400">·</span>
          <span className="text-sky-200">{deckTitle}</span>
        </div>

        {playStyle === "Challenge" ? (
          <div className="inline-flex items-center gap-1 rounded-full bg-slate-950/75 border border-white/15 px-3 py-1.5 backdrop-blur-sm">
            {Array.from({ length: MAX_HEARTS }, (_, i) => (
              <Heart
                key={i}
                size={15}
                className={
                  i < frame.hearts
                    ? "fill-rose-500 text-rose-500"
                    : "text-slate-600"
                }
              />
            ))}
          </div>
        ) : (
          <div className="inline-flex items-center gap-1 rounded-full bg-slate-950/75 border border-emerald-400/30 px-3 py-1.5 text-xs font-extrabold text-emerald-300">
            <InfinityIcon size={14} />
            <span>{t("dictation.arena.chillMode")}</span>
          </div>
        )}
      </div>

      {/* Right-Side Vertical Arcade Dock */}
      <div className="absolute top-16 right-3.5 z-20 flex flex-col gap-2">
        <button
          type="button"
          onClick={onExit}
          title={t("dictation.shooter.exitBtn")}
          aria-label={t("dictation.shooter.exitBtn")}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/80 border border-white/20 text-white hover:bg-rose-600 transition-colors cursor-pointer backdrop-blur-sm"
        >
          <X size={16} />
        </button>
        <button
          type="button"
          onClick={() => {
            if (!isRoundFinished) setIsPaused((p) => !p);
          }}
          disabled={isRoundFinished}
          title={
            isPaused
              ? t("dictation.shooter.resumeBtn")
              : t("dictation.shooter.pauseBtn")
          }
          aria-label={
            isPaused
              ? t("dictation.shooter.resumeBtn")
              : t("dictation.shooter.pauseBtn")
          }
          className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/80 border border-white/20 text-white hover:bg-white/20 transition-colors cursor-pointer backdrop-blur-sm disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {isPaused ? <Play size={15} /> : <Pause size={15} />}
        </button>
        <button
          type="button"
          onClick={handleReplayActiveAudio}
          title={t("dictation.shooter.replayAudioBtn")}
          aria-label={t("dictation.shooter.replayAudioBtn")}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/80 border border-white/20 text-sky-300 hover:bg-sky-500/30 transition-colors cursor-pointer backdrop-blur-sm"
        >
          <Volume2 size={16} />
        </button>
        <button
          type="button"
          onClick={handlePeekNextLetter}
          title={t("dictation.shooter.peekNextBtn")}
          aria-label={t("dictation.shooter.peekNextBtn")}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/80 border border-white/20 text-amber-300 hover:bg-amber-500/30 transition-colors cursor-pointer backdrop-blur-sm"
        >
          <Eye size={16} />
        </button>
        {onReshuffle && (
          <button
            type="button"
            onClick={onReshuffle}
            title={t("dictation.shooter.reshuffleBtn")}
            aria-label={t("dictation.shooter.reshuffleBtn")}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/80 border border-white/20 text-sky-300 hover:bg-sky-500/30 transition-colors cursor-pointer backdrop-blur-sm"
          >
            <Shuffle size={15} />
          </button>
        )}
        <button
          type="button"
          onClick={toggleMute}
          title={t(
            sfxMuted ? "dictation.arena.unmuteSfx" : "dictation.arena.muteSfx",
          )}
          aria-label={t(
            sfxMuted ? "dictation.arena.unmuteSfx" : "dictation.arena.muteSfx",
          )}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/80 border border-white/20 text-slate-200 hover:bg-white/20 transition-colors cursor-pointer backdrop-blur-sm"
        >
          {sfxMuted ? <VolumeX size={15} /> : <Music size={15} />}
        </button>
      </div>

      {/* Laser Beams & Spark Particles SVG Layer */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 z-10 h-full w-full"
        aria-hidden="true"
      >
        {/* Neon Glow Underlay */}
        {frame.lasers.map((laser) => (
          <line
            key={`glow-${laser.id}`}
            x1={laser.fromX}
            y1={laser.fromY}
            x2={laser.toX}
            y2={laser.toY}
            stroke={subMode === "sound" ? "#f59e0b" : "#0284c7"}
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.55"
          />
        ))}

        {/* Crisp Laser Beam Core */}
        {frame.lasers.map((laser) => (
          <line
            key={laser.id}
            x1={laser.fromX}
            y1={laser.fromY}
            x2={laser.toX}
            y2={laser.toY}
            stroke={subMode === "sound" ? "#fef08a" : "#e0f2fe"}
            strokeWidth="0.85"
            strokeLinecap="round"
            opacity="0.95"
          />
        ))}

        {/* Turret Muzzle Flash */}
        {nowClock - frame.turretFlashAt < 120 && (
          <circle
            cx={50}
            cy={88}
            r={2.5}
            fill={subMode === "sound" ? "#fde047" : "#38bdf8"}
            opacity="0.85"
          />
        )}

        {/* Burst Explosion Particles */}
        {frame.particles.map((p) => {
          const ageRatio = Math.min(1, (nowClock - p.bornAt) / 550);
          const opacity = Math.max(0, 1 - ageRatio);
          return (
            <circle
              key={p.id}
              cx={p.xPct}
              cy={p.yPct}
              r={p.size * (1 - ageRatio * 0.4)}
              fill={p.color}
              opacity={opacity}
            />
          );
        })}
      </svg>

      {/* Falling Word Capsules */}
      <div className="relative z-10 h-[440px] w-full">
        {frame.active.map((entity) => {
          const isLocked = entity.uid === frame.lockedUid;
          const isWrongFlash =
            entity.wrongFlashAt > 0 && nowClock - entity.wrongFlashAt < 200;
          const letters = entity.target.cleanKey.split("");

          const pillTheme =
            entity.variant === "amber"
              ? "bg-amber-950/90 border-amber-400 shadow-[0_0_22px_rgba(251,191,36,0.35)]"
              : entity.variant === "violet"
                ? "bg-fuchsia-950/90 border-fuchsia-400 shadow-[0_0_20px_rgba(217,70,239,0.35)]"
                : "bg-emerald-950/90 border-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.35)]";

          return (
            <div
              key={entity.uid}
              style={{
                left: `${entity.xPct}%`,
                top: `${entity.yPct}%`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 transition-transform ${
                isWrongFlash ? "scale-95 border-rose-500" : ""
              }`}
            >
              {/* Mode 3: Meaning ABOVE + _____ Blanks BELOW inside falling card */}
              {subMode === "meaning" ? (
                <div
                  className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 px-4 py-2.5 backdrop-blur-sm ${pillTheme} ${
                    isLocked ? "ring-4 ring-amber-300/80 scale-105" : ""
                  }`}
                >
                  <span className="text-sm sm:text-base font-black text-white text-center max-w-[200px]">
                    {entity.target.meaningVi}
                  </span>
                  <div className="flex items-center gap-1 font-mono text-base sm:text-lg font-black tracking-wider">
                    {letters.map((ch, idx) => (
                      <span
                        key={idx}
                        className={
                          idx < entity.typedCount
                            ? "text-amber-300"
                            : "text-slate-300/80"
                        }
                      >
                        {idx < entity.typedCount ? ch : "_"}
                      </span>
                    ))}
                    <span className="ml-1.5 rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                      {letters.length}
                    </span>
                  </div>
                </div>
              ) : subMode === "sound" ? (
                /* Mode 1: Audio Icon + Visual Hint Clue + Hidden _ _ _ _ _ tiles */
                <div
                  className={`flex flex-col items-center gap-1 rounded-2xl border-2 px-4 py-2.5 backdrop-blur-sm transition-transform ${pillTheme} ${
                    isLocked
                      ? "ring-4 ring-amber-300/80 scale-105"
                      : prioritySoundCard?.uid === entity.uid
                        ? "ring-2 ring-amber-300/60"
                        : "opacity-90"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      simRef.current.lockedUid = entity.uid;
                      speakTargetWord(
                        entity.target.word,
                        entity.target.voiceName,
                      );
                    }}
                    className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200 hover:text-white cursor-pointer"
                  >
                    <Volume2
                      size={14}
                      className={
                        prioritySoundCard?.uid === entity.uid
                          ? "animate-pulse text-amber-300"
                          : "text-amber-300/75"
                      }
                    />
                    <span>
                      {t("dictation.shooter.soundFallPrompt", {
                        count: letters.length,
                      })}
                    </span>
                  </button>
                  <div className="flex items-center gap-1.5 font-mono text-lg font-black tracking-widest">
                    {letters.map((ch, idx) => (
                      <span
                        key={idx}
                        className={
                          idx < entity.typedCount
                            ? "text-amber-300"
                            : "text-amber-100/45"
                        }
                      >
                        {idx < entity.typedCount ? ch : "_"}
                      </span>
                    ))}
                  </div>
                </div>
              ) : subMode === "meteor" ? (
                /* Mode 4: Flaming Cyber Plasma Meteor with Cratered Asteroid & Visual Recognition Card */
                <div className="relative flex flex-col items-center">
                  <div className="absolute -top-12 h-20 w-16 -translate-y-1 bg-gradient-to-t from-orange-500 via-amber-400 to-transparent blur-md opacity-90 animate-pulse pointer-events-none" />

                  {/* 3D Cratered Asteroid SVG */}
                  <div className="relative z-10 -mb-3 flex items-center justify-center filter drop-shadow-[0_0_18px_rgba(245,158,11,0.7)] animate-bounce">
                    <svg
                      className="h-16 w-16"
                      viewBox="0 0 100 100"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M 50 10 C 75 10 90 28 88 52 C 86 74 72 90 48 88 C 24 86 10 72 12 48 C 14 26 28 10 50 10 Z"
                        fill="#78716c"
                        stroke="#ea580c"
                        strokeWidth="3.5"
                      />
                      <path
                        d="M 48 88 C 72 90 86 74 88 52 C 78 58 60 70 48 88 Z"
                        fill="#57534e"
                        opacity="0.8"
                      />
                      <circle
                        cx="36"
                        cy="38"
                        r="9"
                        fill="#44403c"
                        stroke="#292524"
                        strokeWidth="1.5"
                      />
                      <circle
                        cx="64"
                        cy="42"
                        r="11"
                        fill="#44403c"
                        stroke="#292524"
                        strokeWidth="1.5"
                      />
                      <circle
                        cx="48"
                        cy="66"
                        r="7"
                        fill="#44403c"
                        stroke="#292524"
                        strokeWidth="1.5"
                      />
                      <path
                        d="M 32 30 Q 42 42 54 36"
                        stroke="#f59e0b"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 52 52 Q 62 60 70 50"
                        stroke="#f97316"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>

                  {/* Prompt Card */}
                  <div
                    className={`relative z-20 flex flex-col items-center rounded-2xl border-2 bg-slate-950/95 px-5 py-2.5 backdrop-blur-md transition-transform ${
                      priorityMeteor?.uid === entity.uid
                        ? "border-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.65)] ring-2 ring-amber-300/75 scale-105"
                        : "border-amber-500/60 opacity-90"
                    }`}
                  >
                    <span className="text-base sm:text-lg font-black text-white text-center max-w-[260px] drop-shadow-md leading-tight">
                      {entity.target.meaningVi}
                    </span>
                  </div>
                </div>
              ) : (
                /* Mode 2 (Word Shooter): Clean Bright Word Capsule */
                <div
                  className={`inline-flex items-center rounded-full border-2 px-4 py-1.5 text-base sm:text-lg font-black tracking-wide backdrop-blur-sm ${pillTheme} ${
                    isLocked ? "ring-4 ring-sky-300/80 scale-110" : ""
                  }`}
                >
                  <div>
                    <span className="text-emerald-300">
                      {entity.target.cleanKey.slice(0, entity.typedCount)}
                    </span>
                    <span className="text-white">
                      {entity.target.cleanKey.slice(entity.typedCount)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* Lightweight transient XP / Miss spark tags kept clear of active words */}
        {frame.popups.map((popup) => (
          <div
            key={popup.id}
            style={{
              left: `${popup.xPct}%`,
              top: `${popup.yPct}%`,
            }}
            className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border px-2.5 py-0.5 text-xs font-black shadow-md transition-opacity ${
              popup.isHit
                ? "border-emerald-300/80 bg-emerald-950/90 text-emerald-200"
                : "border-rose-400/80 bg-rose-950/90 text-rose-200"
            }`}
          >
            {popup.isHit ? `+${popup.xpDelta} XP` : popup.word}
          </div>
        ))}

        {/* Dedicated non-overlapping Word Review Dock anchored below the falling lanes */}
        {frame.lastFeedback && (
          <div
            key={frame.lastFeedback.id}
            className={`pointer-events-none absolute left-3 sm:left-5 bottom-2 z-20 max-w-[calc(50%-36px)] rounded-xl border px-3 py-1.5 backdrop-blur-md shadow-lg ${
              frame.lastFeedback.isHit
                ? "border-emerald-400/60 bg-slate-950/90 text-white"
                : "border-rose-400/70 bg-rose-950/92 text-rose-100"
            }`}
          >
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-black leading-tight">
              <span
                className={
                  frame.lastFeedback.isHit ? "text-amber-300" : "text-rose-200"
                }
              >
                {frame.lastFeedback.word}
              </span>
              {frame.lastFeedback.ipa && (
                <span className="font-mono text-[10px] font-medium text-slate-300">
                  {frame.lastFeedback.ipa}
                </span>
              )}
              {frame.lastFeedback.xpDelta > 0 && (
                <span className="rounded-full bg-emerald-500/25 px-1.5 py-0.5 text-[10px] text-emerald-300">
                  +{frame.lastFeedback.xpDelta} XP
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[11px] font-semibold text-sky-200 m-0">
              {frame.lastFeedback.meaningVi}
            </p>
          </div>
        )}
      </div>

      {/* Live Mascot Phin Combo Cheer Bubble */}
      {frame.phinCheer && (
        <div
          className="pointer-events-none absolute bottom-16 right-4 sm:right-8 z-30 flex items-end gap-3 animate-bounce"
          style={{ animationDuration: "1.2s" }}
        >
          <div className="relative rounded-2xl border-2 border-sky-300 bg-gradient-to-r from-sky-950/95 via-brand-950/95 to-slate-900/95 px-4 py-2.5 text-white shadow-[0_0_25px_rgba(56,189,248,0.5)] backdrop-blur-md">
            <div className="flex items-center gap-1.5 pb-0.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-sky-400">
                {t("dictation.arena.phinCheerLabel")}
              </span>
              <span className="rounded-full bg-amber-400/20 border border-amber-400/40 px-1.5 py-0.5 text-[9px] font-black text-amber-300">
                {frame.phinCheer.combo}x Combo
              </span>
            </div>
            <p className="text-xs sm:text-sm font-black text-sky-100 m-0">
              {t(frame.phinCheer.messageKey)}
            </p>
            <div className="absolute -bottom-2 right-6 h-3 w-3 rotate-45 border-b-2 border-r-2 border-sky-300 bg-slate-900" />
          </div>

          <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-sky-300/80 bg-gradient-to-b from-sky-400 to-brand-700 p-0.5 shadow-[0_0_20px_rgba(56,189,248,0.7)] ring-2 ring-white/40">
            <img
              src="/assets/games/spelling-bee.webp"
              alt="Phin the Dolphin"
              decoding="async"
              className="h-full w-full object-cover rounded-xl"
            />
            <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-xs">
              <Sparkles size={10} />
            </span>
          </div>
        </div>
      )}

      {/* Meteor Mode 1-2-3-4 Choice Pads */}
      {subMode === "meteor" && priorityMeteor?.choices && (
        <div className="relative z-20 border-t-2 border-amber-500/75 bg-slate-950/85 px-4 py-3 backdrop-blur-md">
          <div className="mx-auto max-w-3xl grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {priorityMeteor.choices.map((choice) => {
              const isPressed = activePressedKey === choice.key;
              return (
                <button
                  key={choice.key}
                  type="button"
                  onClick={() => handleSelectMeteorChoice(choice.key)}
                  className={`group flex items-center gap-2 rounded-2xl border-2 p-2.5 text-left transition-all active:scale-95 cursor-pointer shadow-md ${
                    isPressed
                      ? "border-amber-300 bg-amber-500/30 scale-105 shadow-[0_0_20px_rgba(245,158,11,0.6)] ring-2 ring-amber-400"
                      : "border-slate-700/80 bg-slate-900/90 hover:border-amber-400 hover:bg-slate-800"
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl font-black text-xs shadow-2xs transition-all ${
                      isPressed
                        ? "bg-amber-300 text-slate-950 scale-110"
                        : "bg-amber-400 text-slate-950 group-hover:bg-amber-300"
                    }`}
                  >
                    {choice.key}
                  </span>
                  <span
                    className={`text-xs sm:text-sm font-black truncate transition-colors ${
                      isPressed
                        ? "text-amber-100"
                        : "text-white group-hover:text-amber-200"
                    }`}
                  >
                    {choice.word}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom Red Laser Line + Turret + Live Typing Bar */}
      <div className="relative z-20 border-t-2 border-rose-500/75 bg-slate-950/75 px-4 py-3 backdrop-blur-sm">
        {/* Spaceship / Turret sitting centered on the defense line */}
        <div
          className="pointer-events-none absolute left-1/2 -top-7 -translate-x-1/2"
          aria-hidden="true"
        >
          <div
            className="flex h-14 w-14 items-center justify-center transition-transform duration-100 origin-center"
            style={{ transform: `rotate(${frame.turretAngleDeg}deg)` }}
          >
            {subMode === "sound" ? (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 border-2 border-amber-100 shadow-[0_0_28px_rgba(251,191,36,0.9)] ring-2 ring-amber-300/50">
                <Volume2 size={22} className="text-amber-950" />
              </div>
            ) : (
              <svg
                viewBox="0 0 54 54"
                className="h-14 w-14 drop-shadow-[0_0_20px_rgba(56,189,248,0.95)]"
                fill="none"
              >
                {/* Side fin stabilizers */}
                <path
                  d="M12 42 C8 32 10 26 18 24 L20 36 Z"
                  fill="#0284C7"
                  stroke="#7DD3FC"
                  strokeWidth="1.5"
                />
                <path
                  d="M42 42 C46 32 44 26 36 24 L34 36 Z"
                  fill="#0284C7"
                  stroke="#7DD3FC"
                  strokeWidth="1.5"
                />
                {/* Main Hull (Hydrodynamic Dolphin Shape) */}
                <path
                  d="M27 3 C20 14 17 28 17 45 C23 41 31 41 37 45 C37 28 34 14 27 3 Z"
                  fill="url(#cannonHullGrad)"
                  stroke="#BAE6FD"
                  strokeWidth="1.8"
                />
                {/* Plasma Barrel Muzzle */}
                <rect
                  x="24"
                  y="2"
                  width="6"
                  height="10"
                  rx="2"
                  fill="#38BDF8"
                  stroke="#E0F2FE"
                  strokeWidth="1"
                />
                {/* Glowing Energy Core Orb */}
                <circle cx="27" cy="27" r="6.5" fill="#38BDF8" />
                <circle cx="27" cy="27" r="4" fill="#FDE047" />
                <circle cx="25.5" cy="25.5" r="1.5" fill="#FFFFFF" />
                <defs>
                  <linearGradient
                    id="cannonHullGrad"
                    x1="27"
                    y1="3"
                    x2="27"
                    y2="45"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop stopColor="#38BDF8" />
                    <stop offset="0.6" stopColor="#0284C7" />
                    <stop offset="1" stopColor="#0369A1" />
                  </linearGradient>
                </defs>
              </svg>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
          <div className="flex items-center gap-2">
            {lockedTarget ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/20 border border-sky-400/40 px-2.5 py-1 font-extrabold text-sky-200">
                <span>{t("dictation.shooter.lockedLabel")}</span>
                <span className="font-mono text-amber-300">
                  {lockedTarget.target.cleanKey.slice(
                    0,
                    lockedTarget.typedCount,
                  )}
                  {lockedTarget.target.cleanKey
                    .slice(lockedTarget.typedCount)
                    .replace(/./g, "_")}
                </span>
              </span>
            ) : (
              <span className="font-semibold text-slate-300">
                {t("dictation.shooter.typeDirectHint")}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-bold text-slate-300">
            <button
              type="button"
              onClick={handleReplayActiveAudio}
              className="rounded-lg bg-white/10 px-2.5 py-1 hover:bg-white/20 cursor-pointer"
            >
              {t("dictation.shooter.replayAudioBtn")}
            </button>
            <button
              type="button"
              onClick={handlePeekNextLetter}
              className="rounded-lg bg-amber-500/20 border border-amber-400/35 px-2.5 py-1 text-amber-200 hover:bg-amber-500/30 cursor-pointer"
            >
              {t("dictation.shooter.peekNextBtn")}
            </button>
          </div>
        </div>
      </div>

      {/* Pause Overlay */}
      {isPaused && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/80 backdrop-blur-sm text-center p-6">
          <p className="text-2xl font-black text-white m-0">
            {t("dictation.shooter.pausedTitle")}
          </p>
          <p className="mt-1 text-sm text-slate-300">
            {t("dictation.shooter.pausedHint")}
          </p>
          <button
            type="button"
            onClick={() => setIsPaused(false)}
            className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-6 py-2.5 text-sm font-black text-slate-950 shadow-lg hover:bg-amber-300 cursor-pointer"
          >
            <Play size={16} />
            {t("dictation.shooter.resumeBtn")}
          </button>
        </div>
      )}
    </div>
  );
}
