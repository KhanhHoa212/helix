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
import { useTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { confidenceStep, type SkillRow } from "../proficiencyModel";
import { SkillLevelTrack } from "./SkillLevelTrack";

const SKILL_ICONS: Record<string, LucideIcon> = {
  Grammar: SpellCheck,
  Vocabulary: Languages,
  Reading: BookText,
  Listening: Headphones,
  Speaking: Mic,
  Writing: PenLine,
  Pronunciation: Volume2,
};

const STATE_TONE: Record<SkillRow["state"], string> = {
  measured: "border-brand-200 bg-brand-50 text-brand-800",
  holding: "border-amber-200 bg-amber-50 text-amber-800",
  gathering: "border-slate-200 bg-slate-50 text-slate-700",
  unmeasured: "border-slate-200 bg-slate-50 text-slate-600",
};

export function SkillLevelCard({ row }: { row: SkillRow }) {
  const { t } = useTranslation();
  const Icon = SKILL_ICONS[row.skill] ?? BookText;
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
  return (
    <section
      data-skill-card={row.skill}
      data-skill-state={row.state}
      className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 font-semibold text-slate-900">
          <Icon size={16} className="shrink-0 text-brand-700" aria-hidden />
          {name}
        </h3>
        <span
          className={cn(
            "rounded-full border px-2.5 py-0.5 text-xs font-semibold",
            STATE_TONE[row.state],
          )}
        >
          {row.level && row.state !== "gathering"
            ? t("assessments:adaptive.levelLabel", { level: row.level })
            : t(`assessments:adaptive.profile.state.${row.state}`)}
        </span>
      </div>
      <SkillLevelTrack level={row.level} label={label} />
      {row.state === "holding" && row.heldLevel && (
        <p className="text-xs leading-5 text-amber-900">
          {t("assessments:adaptive.profile.heldNote", { level: row.heldLevel })}
        </p>
      )}
      {row.state === "gathering" && (
        <p className="text-xs leading-5 text-slate-600">
          {t("assessments:adaptive.profile.gatheringNote")}
        </p>
      )}
      {row.state === "unmeasured" && (
        <p className="text-xs leading-5 text-slate-600">
          {t("assessments:adaptive.profile.unmeasuredNote")}
        </p>
      )}
      {row.level && (
        <p className="text-xs text-slate-500">
          {t(
            `assessments:adaptive.profile.evidence.${confidenceStep(row.confidence)}`,
          )}
          {source && row.measuredAt
            ? ` · ${t("assessments:adaptive.profile.measuredBy", {
                source,
                date: formatDate(row.measuredAt),
              })}`
            : ""}
        </p>
      )}
    </section>
  );
}
