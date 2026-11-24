import { CheckCircle2, Flag, Wrench } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type {
  ProficiencySkillAssessment,
  ProficiencySkillBasis,
  SkillVerdict,
} from "../api/proficiencySummaryApi";

const VERDICT_TONE: Record<SkillVerdict, string> = {
  Strong: "border-emerald-200 bg-emerald-50 text-emerald-800",
  OnTrack: "border-sky-200 bg-sky-50 text-sky-800",
  NeedsWork: "border-amber-200 bg-amber-50 text-amber-800",
  NotEnoughEvidence: "border-slate-200 bg-slate-50 text-slate-500",
};

/** Where the skill stands next to the student's other skills (decided by the server). */
export function VerdictBadge({ verdict }: { verdict: SkillVerdict }) {
  const { t } = useTranslation();
  return (
    <span
      data-skill-verdict={verdict}
      className={cn(
        "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        VERDICT_TONE[verdict],
      )}
    >
      {t(`assessments:adaptive.profile.review.verdict.${verdict}`)}
    </span>
  );
}

function Row({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-2.5">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 space-y-0.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          {label}
        </p>
        <p className="text-sm leading-6 text-slate-700">{children}</p>
      </div>
    </div>
  );
}

/**
 * A tutor's assessment of one skill inside its card: what the student can do, what to work on and the next goal, then the evidence it
 * rests on as a small line the system writes itself (question levels and topics, the only place where counts appear).
 */
export function SkillAssessment({
  assessment,
  basis,
  writing,
}: {
  assessment?: ProficiencySkillAssessment;
  basis?: ProficiencySkillBasis;
  writing: boolean;
}) {
  const { t } = useTranslation();
  if (!assessment && writing)
    return (
      <div
        role="status"
        aria-label={t("assessments:adaptive.profile.summary.writing")}
        className="space-y-2"
      >
        <div className="h-3 w-3/4 animate-pulse rounded bg-slate-100" />
        <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-slate-100" />
      </div>
    );
  if (!assessment && !basis) return null;

  const bands = (basis?.bands ?? [])
    .map((band) =>
      t("assessments:adaptive.profile.review.band", {
        level: band.level,
        correct: band.correct,
        total: band.total,
      }),
    )
    .join(" · ");
  return (
    <div className="space-y-3" data-skill-assessment={basis?.skill}>
      {assessment && (
        <div className="space-y-2.5">
          <Row
            icon={
              <CheckCircle2
                size={15}
                className="text-emerald-600"
                aria-hidden
              />
            }
            label={t("assessments:adaptive.profile.review.canDo")}
          >
            {assessment.canDo}
          </Row>
          <Row
            icon={<Wrench size={15} className="text-amber-600" aria-hidden />}
            label={t("assessments:adaptive.profile.review.workOn")}
          >
            {assessment.workOn}
          </Row>
          {assessment.nextGoal && (
            <Row
              icon={<Flag size={15} className="text-brand-600" aria-hidden />}
              label={t("assessments:adaptive.profile.review.nextGoal")}
            >
              {assessment.nextGoal}
            </Row>
          )}
        </div>
      )}
      {(bands || basis?.weakTopics.length || basis?.strongTopics.length) && (
        <details className="group rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          <summary className="cursor-pointer select-none font-semibold text-slate-600">
            {t("assessments:adaptive.profile.review.basisTitle")}
          </summary>
          <div className="mt-1.5 space-y-1 leading-5">
            {bands && <p>{bands}</p>}
            {basis && basis.strongTopics.length > 0 && (
              <p>
                {t("assessments:adaptive.profile.review.strongTopics", {
                  topics: basis.strongTopics.join(", "),
                })}
              </p>
            )}
            {basis && basis.weakTopics.length > 0 && (
              <p>
                {t("assessments:adaptive.profile.review.weakTopics", {
                  topics: basis.weakTopics.join(", "),
                })}
              </p>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
