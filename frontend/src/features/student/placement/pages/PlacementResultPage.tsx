import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  AlertCircle,
  RotateCcw,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  BookOpen,
  Headphones,
  FileText,
  Target,
} from 'lucide-react'
import { Button, Card } from '@/components/ui'
import { placementApi } from '../api/placementApi'
import { cn } from '@/shared/utils/cn'
import { placementRoutes } from '../paths'

function getSkillIcon(name: string) {
  const lower = name.toLowerCase()
  if (lower.includes('listen')) return <Headphones className="w-4 h-4 text-indigo-600" />
  if (lower.includes('read')) return <BookOpen className="w-4 h-4 text-emerald-600" />
  if (lower.includes('gramm')) return <FileText className="w-4 h-4 text-sky-600" />
  if (lower.includes('vocab')) return <Sparkles className="w-4 h-4 text-amber-600" />
  return <BarChart3 className="w-4 h-4 text-slate-600" />
}

function getSkillBadge(percent: number) {
  if (percent >= 75) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="w-3 h-3" /> Solid Area
      </span>
    )
  }
  if (percent >= 50) {
    return (
      <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-700 border border-sky-200">
        Developing
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-700 border border-amber-200">
      <AlertTriangle className="w-3 h-3" /> Needs Practice
    </span>
  )
}

export function PlacementResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>()
  const attemptNumericId = Number(attemptId)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['placement', 'attempt', attemptNumericId, 'result'],
    queryFn: () => placementApi.getAttemptResult(attemptNumericId),
    enabled: Number.isFinite(attemptNumericId),
    retry: 1,
  })

  const { data: skillAreas } = useQuery({
    queryKey: ['skill-areas'],
    queryFn: placementApi.getSkillAreas,
    staleTime: 10 * 60 * 1000,
  })

  const skillName = (id: string) =>
    skillAreas?.find((s) => String(s.id) === String(id))?.name ?? `Skill ${id}`

  if (isLoading) {
    return (
      <div className="space-y-4 animate-in fade-in duration-200 max-w-4xl mx-auto">
        <div className="h-44 bg-slate-200 rounded-3xl animate-pulse" />
        <div className="h-64 bg-slate-200 rounded-3xl animate-pulse" />
      </div>
    )
  }

  if (isError || !data) {
    return (
      <div className="rounded-3xl bg-white border border-red-200 p-8 text-center space-y-4 max-w-md mx-auto">
        <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
        <p className="font-semibold text-slate-900">Unable to load test results</p>
        <Button variant="outline" onClick={() => refetch()}>
          <RotateCcw className="w-4 h-4" /> Try again
        </Button>
      </div>
    )
  }

  const entries = Object.entries(data.skillScores)
  const sortedSkills = [...entries].sort((a, b) => b[1].percent - a[1].percent)
  const topSkill = sortedSkills.length > 0 && sortedSkills[0][1].percent >= 60 ? sortedSkills[0] : null
  const weakSkill =
    sortedSkills.length > 0 && sortedSkills[sortedSkills.length - 1][1].percent < 60
      ? sortedSkills[sortedSkills.length - 1]
      : null

  return (
    <div className="space-y-6 animate-in fade-in duration-200 text-left max-w-4xl mx-auto">
      {/* Top Header Card */}
      <div className="rounded-3xl bg-white border border-slate-200/90 p-6 sm:p-8 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="space-y-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-600 block">
              Skill Evaluation
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
              <Target className="w-7 h-7 text-sky-600" /> Placement Skill Breakdown
            </h1>
            <p className="text-sm text-slate-500">
              Detailed breakdown across individual skill areas to guide your learning and mentor support.
            </p>
          </div>
          <div className="shrink-0 bg-sky-50 border border-sky-100 rounded-2xl p-4 text-center min-w-[160px]">
            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700 block">
              Total Score
            </span>
            <p className="text-3xl font-black text-slate-900 tabular-nums mt-0.5">
              {data.totalScore}
              <span className="text-base font-semibold text-slate-400">/{data.maxScore}</span>
            </p>
            <span className="text-xs font-semibold text-sky-800 mt-0.5 inline-block">
              {data.percent}% achieved
            </span>
          </div>
        </div>

        {/* Quick Highlights */}
        {(topSkill || weakSkill) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            {topSkill && (
              <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4 flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="w-4 h-4 text-emerald-700" />
                </div>
                <div>
                  <span className="text-xs font-bold text-emerald-800 uppercase tracking-wide block">
                    Strongest Skill
                  </span>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {skillName(topSkill[0])} · {topSkill[1].percent}%
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Great foundation demonstrated in this area.
                  </p>
                </div>
              </div>
            )}
            {weakSkill && (
              <div className="rounded-2xl border border-amber-100 bg-amber-50/70 p-4 flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-amber-100 flex items-center justify-center shrink-0 mt-0.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                </div>
                <div>
                  <span className="text-xs font-bold text-amber-800 uppercase tracking-wide block">
                    Recommended Practice Area
                  </span>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {skillName(weakSkill[0])} · {weakSkill[1].percent}%
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Your mentor will provide extra exercises to strengthen this area.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Detailed Skill Breakdown Card */}
      <Card className="p-6 sm:p-8 space-y-6 overflow-hidden">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-sky-600" /> Evaluated Skill Areas
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Results are based on your answers in each individual section of the placement test.
          </p>
        </div>

        {entries.length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center">No skill breakdown data available.</p>
        ) : (
          <div className="space-y-4">
            {entries.map(([skillId, score]) => {
              const name = skillName(skillId)
              return (
                <div
                  key={skillId}
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:p-5 space-y-2.5 transition-all hover:border-slate-300"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="font-bold text-slate-800 text-sm sm:text-base inline-flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center shadow-2xs">
                        {getSkillIcon(name)}
                      </div>
                      {name}
                    </span>
                    <div className="flex items-center gap-2.5">
                      {getSkillBadge(score.percent)}
                      <span className="tabular-nums font-bold text-slate-900 text-sm">
                        {score.earned}/{score.max} pts
                      </span>
                      <span className="tabular-nums text-xs font-semibold text-slate-500">
                        ({score.percent}%)
                      </span>
                    </div>
                  </div>

                  <div className="h-3 rounded-full bg-slate-200/70 overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all duration-500',
                        score.percent >= 75
                          ? 'bg-emerald-500'
                          : score.percent >= 50
                            ? 'bg-sky-500'
                            : 'bg-amber-500',
                      )}
                      style={{ width: `${Math.min(100, Math.max(4, score.percent))}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <div className="rounded-xl border border-sky-100 bg-sky-50/60 p-4 text-xs text-sky-900 flex items-start gap-2.5">
          <Sparkles className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
          <p>
            <strong>Reference Proficiency &amp; Self-Study Note:</strong> This placement result provides a reference competency profile for you, your Mentor, Coordinator, and Hope School Representative (it does not automatically assign classes). AI Self-Study uses this profile to recommend targeted practice sets across Grammar, Vocabulary, Reading, and Listening.
          </p>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to={placementRoutes.intro}>
          <Button variant="outline" leadingIcon={<ArrowLeft className="w-4 h-4" />}>
            Back to Learning Profile
          </Button>
        </Link>
        <Link to="/student/ai">
          <Button leadingIcon={<Sparkles className="w-4 h-4" />}>
            Open Personalized Self-Study
          </Button>
        </Link>
      </div>
    </div>
  )
}
