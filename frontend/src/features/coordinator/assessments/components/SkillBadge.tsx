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
    badgeClass: "border-brand-200 bg-brand-50 text-brand-800",
    iconClass: "text-brand-600",
  },
  Vocabulary: {
    icon: SpellCheck,
    badgeClass: "border-orange-200 bg-accent-100 text-accent-800",
    iconClass: "text-accent-700",
  },
  Reading: {
    icon: BookOpen,
    badgeClass: "border-teal-200 bg-teal-50 text-teal-800",
    iconClass: "text-teal-600",
  },
  Listening: {
    icon: Headphones,
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
    iconClass: "text-amber-600",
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
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-5",
        meta.badgeClass,
        className,
      )}
    >
      <Icon size={12} aria-hidden="true" className={meta.iconClass} />
      <span>{t(`assessments:catalog.skillName.${skill}`)}</span>
    </span>
  );
}
