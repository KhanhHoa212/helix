/** Speaks an English word with the browser's own voice. Quietly does nothing where speech is unavailable. */
export function canSpeak(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function speak(text: string, rate = 0.9): void {
  if (!canSpeak() || !text) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  utterance.rate = rate;
  const voice =
    synth
      .getVoices()
      .find(
        (v) =>
          v.lang === "en-US" &&
          /natural|google|samantha|aria|jenny/i.test(v.name),
      ) ?? synth.getVoices().find((v) => v.lang.startsWith("en"));
  if (voice) utterance.voice = voice;
  synth.speak(utterance);
}
