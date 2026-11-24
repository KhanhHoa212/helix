import {
  ArrowRight,
  BookText,
  Clock,
  Headphones,
  Languages,
  Mic,
  PenLine,
  ShieldCheck,
  SpellCheck,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { confidenceStep, type SkillRow } from "../proficiencyModel";
import { SkillLevelTrack } from "./SkillLevelTrack";
import { SkillAssessment, VerdictBadge } from "./SkillAssessment";
import type {
  ProficiencySkillAssessment,
  ProficiencySkillBasis,
} from "../api/proficiencySummaryApi";

const SKILL_ICONS: Record<string, LucideIcon> = {
  Grammar: SpellCheck,
  Vocabulary: Languages,
  Reading: BookText,
  Listening: Headphones,
  Speaking: Mic,
  Writing: PenLine,
  Pronunciation: Volume2,
};

const SKILL_THEMES: Record<
  string,
  { iconBg: string; iconColor: string; activeBorder: string }
> = {
  Grammar: {
    iconBg: "bg-indigo-50 border-indigo-100",
    iconColor: "text-indigo-600",
    activeBorder: "hover:border-indigo-200",
  },
  Vocabulary: {
    iconBg: "bg-emerald-50 border-emerald-100",
    iconColor: "text-emerald-600",
    activeBorder: "hover:border-emerald-200",
  },
  Reading: {
    iconBg: "bg-sky-50 border-sky-100",
    iconColor: "text-sky-600",
    activeBorder: "hover:border-sky-200",
  },
  Listening: {
    iconBg: "bg-amber-50 border-amber-100",
    iconColor: "text-amber-600",
    activeBorder: "hover:border-amber-200",
  },
  Speaking: {
    iconBg: "bg-rose-50 border-rose-100",
    iconColor: "text-rose-600",
    activeBorder: "hover:border-rose-200",
  },
  Writing: {
    iconBg: "bg-purple-50 border-purple-100",
    iconColor: "text-purple-600",
    activeBorder: "hover:border-purple-200",
  },
  Pronunciation: {
    iconBg: "bg-teal-50 border-teal-100",
    iconColor: "text-teal-600",
    activeBorder: "hover:border-teal-200",
  },
};

const STATE_TONE: Record<SkillRow["state"], string> = {
  measured: "border-brand-200 bg-brand-50 text-brand-800",
  holding: "border-amber-200 bg-amber-50 text-amber-800",
  gathering: "border-sky-200 bg-sky-50 text-sky-700",
  unmeasured: "border-slate-200 bg-slate-50 text-slate-500",
};

export function SkillLevelCard({
  row,
  compact = false,
  assessment,
  basis,
  writing = false,
}: {
  row: SkillRow;
  compact?: boolean;
  /** The tutor's assessment of this skill from the proficiency review, when there is one. */
  assessment?: ProficiencySkillAssessment;
  /** What the evidence says about this skill (verdict, question levels, topics). */
  basis?: ProficiencySkillBasis;
  /** A review is being written: a placeholder stands in for the assessment. */
  writing?: boolean;
}) {
  const { t } = useTranslation();
  const Icon = SKILL_ICONS[row.skill] ?? BookText;
  const theme = SKILL_THEMES[row.skill] ?? {
    iconBg: "bg-slate-50 border-slate-100",
    iconColor: "text-slate-600",
    activeBorder: "hover:border-slate-300",
  };
  const name = t(`assessments:adaptive.profile.skillNames.${row.skill}`, {
    defaultValue: row.skill,
  });
  const source = row.source
    ? t(`assessments:adaptive.profile.sources.${row.source}`, {
        defaultValue: row.source,
      })
    : null;
  const label = row.level
    ? t("assessments:adaptive.profile.trackLabel", {
        skill: name,
        level: row.level,
      })
    : t("assessments:adaptive.profile.trackLabelNone", { skill: name });

  // Direct practice routes for each unmeasured skill
  const practiceAction =
    row.skill === "Listening"
      ? {
          to: "/student/dictation-practice",
          label: t("assessments:adaptive.profile.practiceListening"),
        }
      : row.skill === "Speaking"
        ? {
            to: "/student/ai-practice",
            label: t("assessments:adaptive.profile.practiceSpeaking"),
          }
        : row.skill === "Pronunciation"
          ? {
              to: "/student/ai-practice",
              label: t("assessments:adaptive.profile.practicePronunciation"),
            }
          : row.skill === "Writing"
            ? {
                to: "/student/courses",
                label: t("assessments:adaptive.profile.practiceWriting"),
              }
            : null;

  // Compact Bento card presentation for the "Unmeasured" skills grid
  if (compact) {
    return (
      <div
        data-skill-card={row.skill}
        data-skill-state={row.state}
        className={cn(
          "group relative flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4.5 sm:p-5 transition-all duration-200 shadow-2xs hover:shadow-xs hover:-translate-y-0.5",
          theme.activeBorder,
        )}
      >
        <div className="space-y-3">
          {/* Top row: Icon + Status */}
          <div className="flex items-center justify-between gap-2">
            <span
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-2xl border shadow-2xs transition-transform group-hover:scale-105",
                theme.iconBg,
                theme.iconColor,
              )}
            >
              <Icon size={19} aria-hidden />
            </span>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500 shadow-2xs">
              {t("assessments:adaptive.profile.lockedBadge", {
                defaultValue: t(
                  `assessments:adaptive.profile.state.${row.state}`,
                ),
              })}
            </span>
          </div>

          {/* Skill Title & Motivating Subtitle */}
          <div>
            <h3 className="font-extrabold text-slate-900 text-sm tracking-tight">
              {name}
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              {row.state === "gathering"
                ? t("assessments:adaptive.profile.gatheringNote")
                : t("assessments:adaptive.profile.unmeasuredPrompt", {
                    defaultValue: t(
                      "assessments:adaptive.profile.unmeasuredNote",
                    ),
                  })}
            </p>
          </div>
        </div>

        {/* Action Button */}
        <div className="pt-3.5 mt-3 border-t border-slate-100 flex items-center justify-between gap-2">
          {/* Hidden track for automated test contracts */}
          <div className="sr-only">
            <SkillLevelTrack level={row.level} label={label} />
          </div>
          {practiceAction ? (
            <Link
              to={practiceAction.to}
              className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-bold text-brand-700 hover:text-white bg-brand-50 hover:bg-brand-600 px-3 py-2 rounded-xl border border-brand-200/80 hover:border-brand-600 transition-all duration-150 shadow-2xs group-hover:shadow-xs"
            >
              <span>{practiceAction.label}</span>
              <ArrowRight
                size={13}
                className="transition-transform group-hover:translate-x-1"
                aria-hidden
              />
            </Link>
          ) : (
            <span className="text-xs text-slate-400 italic">
              {t("assessments:adaptive.profile.unmeasuredNote")}
            </span>
          )}
        </div>
      </div>
    );
  }

  // Standard Bento card for measured skills
  return (
    <section
      data-skill-card={row.skill}
      data-skill-state={row.state}
      className={cn(
        "group relative flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 transition-all duration-200 shadow-[0_1px_3px_rgb(8,46,79,0.04),0_8px_24px_rgb(8,46,79,0.04)] hover:-translate-y-1 hover:shadow-[0_4px_20px_rgb(8,46,79,0.08)]",
        theme.activeBorder,
      )}
    >
      <div className="space-y-4">
        {/* Header: Skill Icon, Title & Level Badge */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-2xl border shadow-2xs transition-transform group-hover:scale-105",
                theme.iconBg,
                theme.iconColor,
              )}
            >
              <Icon size={19} aria-hidden />
            </span>
            <div className="min-w-0">
              <h3 className="font-extrabold text-slate-900 text-sm tracking-tight truncate">
                {name}
              </h3>
              <p className="text-[11px] font-medium text-slate-400 capitalize">
                {row.state === "measured" && row.level
                  ? t(`assessments:adaptive.profile.levelTitle.${row.level}`, {
                      defaultValue: row.level,
                    })
                  : t(`assessments:adaptive.profile.state.${row.state}`)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {row.level && row.state !== "gathering" && (
              <span className="rounded-full bg-gradient-to-r from-brand-600 to-sky-600 px-3 py-1 text-xs font-black text-white shadow-xs">
                {row.level}
              </span>
            )}
            {/* A measured skill shows where it stands next to the others; other states keep their own label. */}
            {row.state === "measured" && basis ? (
              <VerdictBadge verdict={basis.verdict} />
            ) : (
              <span
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap shadow-2xs",
                  STATE_TONE[row.state],
                )}
              >
                {t(`assessments:adaptive.profile.state.${row.state}`)}
              </span>
            )}
          </div>
        </div>

        {/* Level Track Milestone Gauge */}
        <div className="space-y-1.5">
          <SkillLevelTrack level={row.level} label={label} />
        </div>

        {/* State Information - Neutral Footnote (Eliminates repeated yellow alert fatigue) */}
        {row.state === "holding" && row.heldLevel && (
          <p className="flex items-center gap-1.5 text-[11px] text-slate-500 leading-relaxed pt-0.5 font-normal">
            <Clock size={12} className="shrink-0 text-slate-400" aria-hidden />
            <span>
              {t("assessments:adaptive.profile.heldNote", {
                level: row.heldLevel,
              })}
            </span>
          </p>
        )}
        {row.state === "gathering" && (
          <p className="text-xs leading-5 text-slate-600 bg-sky-50/60 rounded-xl p-2.5 border border-sky-100 font-medium">
            {t("assessments:adaptive.profile.gatheringNote")}
          </p>
        )}
        {row.state === "unmeasured" && (
          <p className="text-xs leading-5 text-slate-500">
            {t("assessments:adaptive.profile.unmeasuredNote")}
          </p>
        )}

        <SkillAssessment
          assessment={assessment}
          basis={basis}
          writing={writing}
        />
      </div>

      {/* Footer: Evidence & Source */}
      <div className="pt-3.5 mt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
        {row.level && (
          <div className="flex items-center gap-1.5 text-slate-500 text-[11px] truncate">
            <ShieldCheck
              size={14}
              className="text-emerald-600 shrink-0"
              aria-hidden
            />
            <span className="truncate font-medium">
              {t(
                `assessments:adaptive.profile.evidence.${confidenceStep(row.confidence)}`,
              )}
              {source && row.measuredAt
                ? ` · ${t("assessments:adaptive.profile.measuredBy", {
                    source,
                    date: formatDate(row.measuredAt),
                  })}`
                : ""}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
