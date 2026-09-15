import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Award, AlertCircle, RotateCcw, ArrowLeft, BarChart3 } from 'lucide-react'
import { Button, Card } from '@/components/ui'
import { placementApi } from '../api/placementApi'
import { ROUTES } from '@/shared/constants'
import { cn } from '@/shared/utils'

const LEVEL_LABEL: Record<string, string> = {
  Beginner: 'Sơ cấp (Beginner)',
  Elementary: 'Căn bản (Elementary)',
  Intermediate: 'Trung cấp (Intermediate)',
}

const LEVEL_STYLE: Record<string, string> = {
  Beginner: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Elementary: 'bg-sky-50 text-sky-700 border-sky-200',
  Intermediate: 'bg-violet-50 text-violet-700 border-violet-200',
}

const SKILL_LABEL: Record<string, string> = {
  '3': 'Reading',
  '6': 'Grammar',
  '7': 'Vocabulary',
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
              'inline-block font-bold text-sm px-4 py-1.5 rounded-full border',
              LEVEL_STYLE[data.suggestedLevel] ?? 'bg-slate-50 text-slate-700 border-slate-200',
            )}
          >
            Trình độ gợi ý: {LEVEL_LABEL[data.suggestedLevel] ?? data.suggestedLevel}
          </span>
        </div>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Kết quả này được dùng để gợi ý lớp học phù hợp. Coordinator sẽ xác nhận xếp lớp cho bạn.
        </p>
      </Card>

      <Card
        title="Kết quả theo kỹ năng"
        description="Điểm chi tiết từng nhóm kỹ năng trong bài làm."
      >
        {entries.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có dữ liệu theo kỹ năng.</p>
        ) : (
          <div className="space-y-4">
            {entries.map(([skillId, score]) => (
              <div key={skillId} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4 text-sky-600" />
                    {SKILL_LABEL[skillId] ?? `Kỹ năng ${skillId}`}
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
      </Card>

      <div>
        <Link to={ROUTES.STUDENT_PLACEMENT}>
          <Button variant="outline" leadingIcon={<ArrowLeft className="w-4 h-4" />}>
            Về danh sách bài kiểm tra
          </Button>
        </Link>
      </div>
    </div>
  )
}
