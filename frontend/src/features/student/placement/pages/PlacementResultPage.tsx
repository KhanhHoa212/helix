import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Award, AlertCircle, RotateCcw, ArrowLeft, BarChart3 } from 'lucide-react'
import { Button, Card } from '@/components/ui'
import { placementApi } from '../api/placementApi'
import { cn } from '@/shared/utils/cn'
import { placementRoutes } from '../paths'
import { CEFR_DESCRIPTION, CEFR_LABEL } from '../types'

const CEFR_STYLE: Record<string, string> = {
  A1: 'bg-slate-100 text-slate-700 border-slate-300',
  A2: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  B1: 'bg-sky-50 text-sky-700 border-sky-200',
  B2: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  C1: 'bg-violet-50 text-violet-700 border-violet-200',
  C2: 'bg-amber-50 text-amber-700 border-amber-200',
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
    skillAreas?.find((s) => String(s.id) === String(id))?.name ?? `Kỹ năng ${id}`

  if (isLoading) {
    return (
      <div className="space-y-4 animate-in fade-in duration-200">
        <div className="h-48 bg-slate-200 rounded-3xl animate-pulse" />
        <div className="h-32 bg-slate-200 rounded-3xl animate-pulse" />
      </div>
    )
  }

  if (isError || !data) {
    return (
      <div className="rounded-3xl bg-white border border-red-200 p-8 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
        <p className="font-semibold text-slate-900">Không tải được kết quả</p>
        <Button variant="outline" onClick={() => refetch()}>
          <RotateCcw className="w-4 h-4" /> Thử lại
        </Button>
      </div>
    )
  }

  const entries = Object.entries(data.skillScores)

  return (
    <div className="space-y-6 animate-in fade-in duration-200 text-left">
      <Card className="p-6 sm:p-8 text-center space-y-4 overflow-hidden">
        <div className="mx-auto w-16 h-16 rounded-full bg-amber-100 flex items-center justify-center">
          <Award className="w-8 h-8 text-amber-600" />
        </div>
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Kết quả bài kiểm tra
          </p>
          <p className="text-4xl font-black text-slate-900 tabular-nums mt-1">
            {data.totalScore}
            <span className="text-lg font-semibold text-slate-400">/{data.maxScore}</span>
          </p>
          <p className="text-sm text-slate-500 mt-1">Đạt {data.percent}% tổng số điểm</p>
        </div>
        <div>
          <span
            className={cn(
              'inline-block font-black text-lg px-5 py-2 rounded-full border',
              CEFR_STYLE[data.cefrLevel] ?? 'bg-slate-50 text-slate-700 border-slate-200',
            )}
          >
            {CEFR_LABEL[data.cefrLevel] ?? data.cefrLevel}
          </span>
          <p className="text-sm text-slate-500 mt-2 max-w-md mx-auto">
            {CEFR_DESCRIPTION[data.cefrLevel] ?? ''}
          </p>
        </div>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Kết quả này được dùng để gợi ý lớp học phù hợp. Coordinator sẽ xác nhận xếp lớp cho bạn.
        </p>
      </Card>

      <Card className="overflow-hidden">
        <div className="p-6">
          <h2 className="font-bold text-slate-900">Kết quả theo kỹ năng</h2>
          <p className="text-sm text-slate-500 mt-0.5">Điểm chi tiết từng nhóm kỹ năng trong bài làm.</p>
        </div>
        <div className="px-6 pb-6">
        {entries.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có dữ liệu theo kỹ năng.</p>
        ) : (
          <div className="space-y-4">
              {entries.map(([skillId, score]) => (
                <div key={skillId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                      <BarChart3 className="w-4 h-4 text-sky-600" />
                      {skillName(skillId)}
                    </span>
                  <span className="tabular-nums text-slate-600">
                    {score.earned}/{score.max} · {score.percent}%
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 transition-all"
                    style={{ width: `${Math.min(100, score.percent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
        </div>
      </Card>

      <div>
        <Link to={placementRoutes.intro}>
          <Button variant="outline" leadingIcon={<ArrowLeft className="w-4 h-4" />}>
            Về danh sách bài kiểm tra
          </Button>
        </Link>
      </div>
    </div>
  )
}
