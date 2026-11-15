import { useEffect, useRef, useState } from "react";
import {
  readPondSoundEnabled,
  savePondSoundEnabled,
} from "@/shared/i18n/preferences";
import type { BreakthroughPhase } from "./PondBreakthroughScene";

type Tone = {
  frequency: number;
  offset: number;
  length: number;
  gain: number;
  type?: OscillatorType;
  sustain?: boolean;
};

/** Arm from a real button gesture so browser autoplay rules cannot swallow the strike. */
export function useBreakthroughAudio(phase: BreakthroughPhase) {
  const [enabled, setEnabled] = useState(readPondSoundEnabled);
  const [unavailable, setUnavailable] = useState(false);
  const [revision, setRevision] = useState(0);
  const context = useRef<AudioContext | null>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      void context.current?.close().catch(() => undefined);
      context.current = null;
    };
  }, []);

  const arm = async (force = false) => {
    if (!force && !enabled) return;
    try {
      context.current ??= new AudioContext();
      const audio = context.current;
      if (audio.state !== "running") await audio.resume();
      if (active.current) {
        setUnavailable(audio.state !== "running");
        setRevision((value) => value + 1);
      }
    } catch {
      if (active.current) setUnavailable(true);
    }
  };

  const toggle = async () => {
    const next = !enabled || unavailable;
    setEnabled(next);
    savePondSoundEnabled(next);
    if (next) await arm(true);
    else await context.current?.suspend().catch(() => undefined);
  };

  useEffect(() => {
    const audio = context.current;
    if (!enabled || !audio || audio.state !== "running") return;
    const charge = ["charging", "beat1", "beat2", "beat3"].indexOf(phase);
    const charging = charge >= 0;
    const duration = charging ? [1.8, 1.9, 1.8, 1.4][charge] : 1.05;
    const notes: Tone[] = charging
      ? [
          {
            frequency: 95 + charge * 16,
            offset: 0,
            length: duration - 0.06,
            gain: 0.16 + charge * 0.018,
            sustain: true,
          },
          // Midrange harmonics carry the weight on laptop and phone speakers.
          {
            frequency: 260 + charge * 46,
            offset: 0,
            length: duration - 0.06,
            gain: 0.105 + charge * 0.015,
            type: "triangle",
            sustain: true,
          },
          {
            frequency: 520 + charge * 65,
            offset: 0,
            length: duration - 0.06,
            gain: 0.035 + charge * 0.005,
            sustain: true,
          },
          ...Array.from({ length: charge + 2 }, (_, i) => ({
            frequency: 145 + charge * 38,
            offset: (i * duration) / (charge + 2),
            length: Math.min(0.38, (duration / (charge + 2)) * 0.9),
            gain: 0.22 + charge * 0.02,
          })),
        ]
      : (phase === "success"
          ? [523, 659, 784, 1046]
          : phase === "failure"
            ? [220, 165, 110]
            : phase === "impact"
              ? [110, 220, 1480, 2190]
              : phase === "revealing"
                ? [260]
                : []
        ).map((frequency, index) => ({
          frequency,
          offset: phase === "impact" ? 0 : index * 0.18,
          length: phase === "impact" ? 0.65 : duration,
          gain:
            phase === "impact"
              ? [0.42, 0.16, 0.055, 0.045][index]
              : phase === "revealing"
                ? 0.09
                : 0.14,
        }));
    const oscillators: OscillatorNode[] = [];
    if (notes.length === 0) return;
    const envelopes: GainNode[] = [];
    const compressor = audio.createDynamicsCompressor();
    compressor.threshold.value = -7.5;
    compressor.knee.value = 12;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.12;
    compressor.connect(audio.destination);
    for (const { frequency, offset, length, gain, type, sustain } of notes) {
      const oscillator = audio.createOscillator();
      const envelope = audio.createGain();
      const start = audio.currentTime + offset;
      oscillator.type = type ?? (phase === "impact" ? "triangle" : "sine");
      oscillator.frequency.setValueAtTime(frequency, start);
      oscillator.frequency.exponentialRampToValueAtTime(
        phase === "impact" && frequency < 200
          ? 42
          : frequency * (charging ? 1.2 : 1.005),
        start + length,
      );
      envelope.gain.setValueAtTime(0.001, start);
      envelope.gain.exponentialRampToValueAtTime(
        gain,
        start + (sustain ? 0.12 : phase === "impact" ? 0.008 : 0.02),
      );
      if (sustain)
        envelope.gain.exponentialRampToValueAtTime(
          gain * 1.18,
          start + length * 0.8,
        );
      else if (phase === "impact")
        envelope.gain.setValueAtTime(gain, start + 0.09);
      envelope.gain.exponentialRampToValueAtTime(0.001, start + length);
      oscillator.connect(envelope);
      envelope.connect(compressor);
      oscillator.start(start);
      oscillator.stop(start + length + 0.04);
      oscillators.push(oscillator);
      envelopes.push(envelope);
    }
    // Filtered air adds pressure to the charge and a physical hit to the hammer.
    let impact: AudioBufferSourceNode | undefined;
    let filter: BiquadFilterNode | undefined;
    if (phase === "impact" || charging) {
      const noiseLength = charging ? duration - 0.03 : 0.3;
      const buffer = audio.createBuffer(
        1,
        Math.ceil(audio.sampleRate * noiseLength),
        audio.sampleRate,
      );
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++)
        samples[i] = Math.random() * 2 - 1;
      impact = audio.createBufferSource();
      impact.buffer = buffer;
      filter = audio.createBiquadFilter();
      filter.type = charging ? "lowpass" : "bandpass";
      filter.frequency.setValueAtTime(
        charging ? 450 + charge * 220 : 1700,
        audio.currentTime,
      );
      if (charging)
        filter.frequency.exponentialRampToValueAtTime(
          1000 + charge * 650,
          audio.currentTime + noiseLength,
        );
      filter.Q.value = 0.7;
      const envelope = audio.createGain();
      envelope.gain.setValueAtTime(charging ? 0.008 : 0.28, audio.currentTime);
      if (charging)
        envelope.gain.exponentialRampToValueAtTime(
          0.055 + charge * 0.01,
          audio.currentTime + noiseLength * 0.8,
        );
      envelope.gain.exponentialRampToValueAtTime(
        0.001,
        audio.currentTime + noiseLength,
      );
      impact.connect(filter);
      filter.connect(envelope);
      envelope.connect(compressor);
      envelopes.push(envelope);
      impact.start();
    }
    return () => {
      for (const oscillator of oscillators) {
        try {
          oscillator.stop();
        } catch {
          /* Already ended. */
        }
        oscillator.disconnect();
      }
      try {
        impact?.stop();
      } catch {
        /* Already ended. */
      }
      impact?.disconnect();
      filter?.disconnect();
      for (const envelope of envelopes) envelope.disconnect();
      compressor.disconnect();
    };
  }, [phase, enabled, revision]);

  const pause = () => context.current?.suspend().catch(() => undefined);
  return { enabled, unavailable, arm, toggle, pause };
}

export type BreakthroughAudio = ReturnType<typeof useBreakthroughAudio>;
