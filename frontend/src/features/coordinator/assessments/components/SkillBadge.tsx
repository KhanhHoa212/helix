import {
  BookOpen,
  Headphones,
  PenTool,
  SpellCheck,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type { CatalogSkillCode } from "../types/catalog";

const SKILL_META: Record<
  CatalogSkillCode,
  { icon: LucideIcon; badgeClass: string; iconClass: string }
> = {
  Grammar: {
    icon: PenTool,
    badgeClass: "border-sky-200 bg-sky-50 text-sky-900",
    iconClass: "text-sky-700",
  },
  Vocabulary: {
    icon: SpellCheck,
    badgeClass: "border-violet-200 bg-violet-50 text-violet-900",
    iconClass: "text-violet-700",
  },
  Reading: {
    icon: BookOpen,
    badgeClass: "border-teal-200 bg-teal-50 text-teal-900",
    iconClass: "text-teal-700",
  },
  Listening: {
    icon: Headphones,
    badgeClass: "border-amber-200 bg-amber-50 text-amber-900",
    iconClass: "text-amber-700",
  },
};

export function catalogSkillIcon(skill: CatalogSkillCode): LucideIcon {
  return SKILL_META[skill].icon;
}

export interface SkillBadgeProps {
  skill: CatalogSkillCode;
  className?: string;
}

/** Shared skill indicator badge with consistent icon and WCAG AA contrast. */
export function SkillBadge({ skill, className }: SkillBadgeProps) {
  const { t } = useTranslation();
  const meta = SKILL_META[skill];
  const Icon = meta.icon;

  return (
    <span
      data-catalog-skill={skill}
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold leading-5 shrink-0",
        meta.badgeClass,
        className,
      )}
    >
      <Icon size={12} aria-hidden="true" className={meta.iconClass} />
      <span>{t(`assessments:catalog.skillName.${skill}`)}</span>
    </span>
  );
}
