import {
  CircleHelp,
  Compass,
  HeartHandshake,
  Lightbulb,
  MessagesSquare,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { LEARNING_GOAL_PRESETS } from "@/features/student/constants";
import { DEFAULT_SCENARIOS, getLocalizedScenario } from "./scenarios";
import type { AiScenarioPreset } from "../types";

/**
 * Free speaking ("free chat" in the code): the learner talks out loud to the AI about anything. It is an ordinary call whose scenario id the server knows
 * (Helix.Application ... AiPractice/Common/FreeChat.cs): the server gives it no goals and no turn limit, never scores it
 * and never lets it move the speaking level. Keep the id and the partner's name in step with FreeChat.cs.
 */
export const FREE_CHAT_ID = "free-chat";

export function isFreeChat(scenarioId?: string | null): boolean {
  return scenarioId === FREE_CHAT_ID;
}

/** Not part of DEFAULT_SCENARIOS: free chat is not a topic, so it never appears in the topic list or its recommendation. */
export const FREE_CHAT_SCENARIO: AiScenarioPreset = {
  id: FREE_CHAT_ID,
  title: "Free Speaking",
  goalCategory: LEARNING_GOAL_PRESETS[0],
  characterName: "Maya",
  aiRole: "Friendly Chat Partner",
  voiceName: "en-US-AvaNeural",
  description:
    "Speak out loud about anything you like. No topic, no goals, no limit.",
  openingPrompt:
    "Hi, I'm Maya! There's no topic today, so we can talk about anything you like. What's on your mind?",
  suggestedStarters: [
    "I don't have a special topic. Can we just chat?",
    "Honestly, I'm a little tired today.",
    "Can you tell me about yourself first?",
  ],
};

/** Ways to begin a free chat. Only the first line the partner says differs: after that the learner leads. */
export interface FreeChatOpener {
  id: "anything" | "vent" | "day" | "ask" | "dreams" | "opinion";
  icon: LucideIcon;
  openingPrompt: string;
  suggestedStarters: string[];
}

export const FREE_CHAT_OPENERS: FreeChatOpener[] = [
  {
    id: "anything",
    icon: MessagesSquare,
    openingPrompt: FREE_CHAT_SCENARIO.openingPrompt,
    suggestedStarters: FREE_CHAT_SCENARIO.suggestedStarters,
  },
  {
    id: "vent",
    icon: HeartHandshake,
    openingPrompt:
      "Hi, it's Maya. I'm here and I'm listening. How are you really feeling today? Take your time.",
    suggestedStarters: [
      "I feel a bit stressed about school.",
      "Something happened today and I want to talk about it.",
      "I'm okay, but I feel a little lonely.",
    ],
  },
  {
    id: "day",
    icon: Sun,
    openingPrompt:
      "Hi! Tell me about your day so far. What was the best part, and what was the hardest part?",
    suggestedStarters: [
      "My day was pretty good. I had lunch with my friends.",
      "It was a long day because I had a lot of homework.",
      "Nothing special happened, but I'm happy to chat.",
    ],
  },
  {
    id: "ask",
    icon: CircleHelp,
    openingPrompt:
      "Hi! Ask me anything you're curious about: life, school, travel, music, or even English. What would you like to know?",
    suggestedStarters: [
      "What do you like to do in your free time?",
      "Can you give me some tips to speak English more confidently?",
      "What's the best place you've ever visited?",
    ],
  },
  {
    id: "dreams",
    icon: Compass,
    openingPrompt:
      "Hi! Let's talk about the future. What's something you really want to do one day?",
    suggestedStarters: [
      "I want to travel to Japan one day.",
      "I'd like to become a doctor, but I'm not sure yet.",
      "I don't know yet. Can you help me think about it?",
    ],
  },
  {
    id: "opinion",
    icon: Lightbulb,
    openingPrompt:
      "Here's a fun question to start: would you rather live in a big city or a small town? Tell me why!",
    suggestedStarters: [
      "I'd rather live in a big city because there's always something to do.",
      "I prefer a small town because it's quiet and peaceful.",
      "It depends. Can I ask you the same question first?",
    ],
  },
];

/** The preset a call was started from: a topic of the catalogue, or the free chat. */
export function findScenario(
  scenarioId?: string | null,
): AiScenarioPreset | undefined {
  if (isFreeChat(scenarioId)) return FREE_CHAT_SCENARIO;
  return DEFAULT_SCENARIOS.find((s) => s.id === scenarioId);
}

/** A call's title in the UI language: the catalogue's translation by scenario id, else the title the server stored. */
export function scenarioDisplayTitle(
  scenarioId: string | null | undefined,
  storedTitle: string,
  isVi: boolean,
): string {
  const preset = findScenario(scenarioId);
  return preset ? getLocalizedScenario(preset, isVi).title : storedTitle;
}

/** Free chat preset that opens with the given opener (the default opener when none is given). */
export function freeChatWith(opener?: FreeChatOpener): AiScenarioPreset {
  if (!opener) return FREE_CHAT_SCENARIO;
  return {
    ...FREE_CHAT_SCENARIO,
    openingPrompt: opener.openingPrompt,
    suggestedStarters: opener.suggestedStarters,
  };
}
