import * as speechPlayer from "@/shared/audio/speechPlayer";

/** Speaks an English word with the browser's own voice. Quietly does nothing where speech is unavailable. */
export function canSpeak(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

const OWNER = "vocab";

export function speak(text: string, rate = 0.9): void {
  if (!canSpeak() || !text) return;
  // Through the app's one voice: a word never plays over another voice, and starting it ends that one.
  speechPlayer.speak({ owner: OWNER, text, browserRate: rate });
}
