import {
  BookText,
  Headphones,
  Languages,
  Mic,
  PenLine,
  SpellCheck,
  Volume2,
  type LucideIcon,
} from "lucide-react";

export interface SkillVisual {
  icon: LucideIcon;
  iconBg: string;
  iconColor: string;
}

export const SKILL_VISUALS: Record<string, SkillVisual> = {
  Grammar: {
    icon: SpellCheck,
    iconBg: "bg-indigo-50",
    iconColor: "text-indigo-600",
  },
  Vocabulary: {
    icon: Languages,
    iconBg: "bg-emerald-50",
    iconColor: "text-emerald-600",
  },
  Reading: {
    icon: BookText,
    iconBg: "bg-sky-50",
    iconColor: "text-sky-600",
  },
  Listening: {
    icon: Headphones,
    iconBg: "bg-amber-50",
    iconColor: "text-amber-600",
  },
  Speaking: {
    icon: Mic,
    iconBg: "bg-rose-50",
    iconColor: "text-rose-600",
  },
  Writing: {
    icon: PenLine,
    iconBg: "bg-purple-50",
    iconColor: "text-purple-600",
  },
  Pronunciation: {
    icon: Volume2,
    iconBg: "bg-teal-50",
    iconColor: "text-teal-600",
  },
};

