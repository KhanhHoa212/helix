import { useSyncExternalStore } from "react";
import {
  getState,
  subscribe,
  type SpeechState,
} from "@/shared/audio/speechPlayer";

/** What the app's one voice is doing right now; re-renders when it changes. */
export function useSpeechPlayerState(): SpeechState {
  return useSyncExternalStore(subscribe, getState, getState);
}
