import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Award,
  AlertCircle,
  RotateCcw,
  Search,
  Eye,
  BarChart3,
  Users,
  TrendingUp,
  School,
  History,
} from 'lucide-react'
import { Button, Card, Input, SlidePanel } from '@/components/ui'
import { assessmentAdminApi } from '../api/assessmentAdminApi'
import { classesApi } from '../../api/classesApi'
import { coursesApi } from '../../api/coursesApi'
import { getApiErrorMessage } from '@/shared/api/getApiErrorMessage'
import { formatDate } from '@/shared/utils/date'
import { cn } from '@/shared/utils/cn'
import { assessmentRoutes } from '../paths'
import { CEFR_DESCRIPTION, CEFR_LABEL } from '../types'
import type { CourseLevel, PlacementOverviewRow, PlacementProgressStatus } from '../types'

const CEFR_STYLE: Record<string, string> = {
  A1: 'bg-slate-100 text-slate-700 border-slate-300',
  A2: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  B1: 'bg-sky-50 text-sky-700 border-sky-200',
  B2: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  C1: 'bg-violet-50 text-violet-700 border-violet-200',
  C2: 'bg-amber-50 text-amber-700 border-amber-200',
}

export function PlacementResultsPage() {
  const [level, setLevel] = useState<CourseLevel | 'All'>('All')
  const [status, setStatus] = useState<PlacementProgressStatus | 'All'>('All')
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<PlacementOverviewRow | null>(null)

  const overviewQuery = useQuery({
    queryKey: ['coord-placement-overview', level, status, appliedSearch, page],
    queryFn: () =>
      assessmentAdminApi.getPlacementOverview({
        level: level === 'All' ? undefined : level,
        status: status === 'All' ? undefined : status,
        search: appliedSearch || undefined,
        pageNumber: page,
        pageSize: 20,
      }),
  })

  const detailQuery = useQuery({
    queryKey: ['coord-placement-detail', selected?.studentId, selected?.attemptId],
    queryFn: () => assessmentAdminApi.getStudentLatestResult(selected!.studentId, selected!.attemptId),
    enabled: selected !== null && selected.attemptId !== null && selected.status !== 'InProgress' && selected.status !== 'NotStarted',
  })

  const { data: skillAreas } = useQuery({
    queryKey: ['skill-areas'],
    queryFn: assessmentAdminApi.getSkillAreas,
    staleTime: 10 * 60 * 1000,
    enabled: selected !== null,
  })

  const skillName = (id: string) =>
    skillAreas?.find((s) => String(s.id) === String(id))?.name ?? `Kỹ năng ${id}`

  const historyQuery = useQuery({
    queryKey: ['coord-placement-history', selected?.studentId],
    queryFn: () => assessmentAdminApi.getStudentPlacementHistory(selected!.studentId),
    enabled: selected !== null,
  })

  // Class suggestions: classes with free seats whose course level matches suggested level.
  const suggestionsQuery = useQuery({
    queryKey: ['coord-placement-suggestions', selected?.studentId, detailQuery.data?.suggestedLevel],
    queryFn: async () => {
      const [classes, courses] = await Promise.all([
        classesApi.list({ pageNumber: 1, pageSize: 100 }),
        coursesApi.list({ pageNumber: 1, pageSize: 100 }),
      ])
      const levelByCourse = new Map(courses.items.map((c) => [c.id, c.level]))
      return classes.items
        .filter(
          (c) =>
            levelByCourse.get(c.courseId) === detailQuery.data?.suggestedLevel &&
            c.status !== 'Archived' &&
            c.status !== 'Completed' &&
            c.activeEnrollmentsCount < c.capacity
        )
        .slice(0, 5)
    },
    enabled: selected !== null && detailQuery.data !== undefined,
  })

  const summary = overviewQuery.data?.summary
  const items = overviewQuery.data?.items ?? []
  const totalPages = overviewQuery.data?.totalPages ?? 0

  const statusLabel: Record<PlacementProgressStatus, string> = {
    NotStarted: 'Chưa làm',
    InProgress: 'Đang làm',
    Completed: 'Đã hoàn thành',
    Expired: 'Hết giờ',
  }

  const statusStyle: Record<PlacementProgressStatus, string> = {
    NotStarted: 'bg-slate-100 text-slate-600 border-slate-200',
    InProgress: 'bg-amber-50 text-amber-700 border-amber-200',
    Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Expired: 'bg-red-50 text-red-700 border-red-200',
  }

  const applySearch = () => {
    setPage(1)
    setAppliedSearch(search.trim())
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200 text-left">
      <div className="rounded-3xl bg-white border border-slate-200/90 p-6 sm:p-8 shadow-2xs space-y-1">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-600 block">
          Xếp lớp theo năng lực
        </span>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
          <Award className="w-7 h-7 text-sky-600" /> Kết quả Placement
        </h1>
        <p className="text-sm text-slate-500">
          Tổng quan toàn bộ học viên đã kiểm tra đầu vào — bấm vào từng em để xem chi tiết và gợi ý lớp.
        </p>
      </div>

      {/* Overview stats */}
      {overviewQuery.isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 bg-slate-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : (
        summary && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="p-4">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5" /> Tổng học viên
              </p>
              <p className="text-2xl font-black text-slate-900 tabular-nums">{summary.totalStudents}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold text-emerald-600 uppercase tracking-wide">Đã hoàn thành</p>
              <p className="text-2xl font-black text-emerald-700 tabular-nums">{summary.completedCount}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold text-amber-600 uppercase tracking-wide">Đang xử lý</p>
              <p className="text-2xl font-black text-amber-700 tabular-nums">{summary.inProgressCount + summary.notStartedCount}</p>
              <p className="text-[11px] text-slate-400">{summary.inProgressCount} đang làm · {summary.notStartedCount} chưa làm</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide inline-flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" /> Điểm TB đã làm
              </p>
              <p className="text-2xl font-black text-slate-900 tabular-nums">{summary.averagePercent}%</p>
            </Card>
          </div>
        )
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex gap-2 flex-1">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && applySearch()}
            placeholder="Tìm tên hoặc email học viên…"
          />
          <Button leadingIcon={<Search className="w-4 h-4" />} onClick={applySearch}>
            Tìm
          </Button>
        </div>
        <div className="flex gap-2">
          {(['All', 'Beginner', 'Elementary', 'Intermediate'] as const).map((l) => (
            <button
              key={l}
              onClick={() => {
                setLevel(l)
                setPage(1)
              }}
              className={cn(
                'px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap',
                level === l
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              )}
            >
              {l === 'All' ? 'Mọi trình độ' : l}
            </button>
          ))}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(['All', 'NotStarted', 'InProgress', 'Completed', 'Expired'] as const).map((value) => (
            <button
              key={value}
              onClick={() => { setStatus(value); setPage(1) }}
              className={cn(
                'px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap',
                status === value
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300',
              )}
            >
              {value === 'All' ? 'Mọi trạng thái' : statusLabel[value]}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {overviewQuery.isLoading ? (
        <div className="h-64 bg-slate-200 rounded-3xl animate-pulse" />
      ) : overviewQuery.isError ? (
        <div className="rounded-3xl bg-white border border-red-200 p-8 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <p className="font-semibold text-slate-900">
            {getApiErrorMessage(overviewQuery.error, 'Không tải được tổng quan.')}
          </p>
          <Button variant="outline" onClick={() => overviewQuery.refetch()}>
            <RotateCcw className="w-4 h-4" /> Thử lại
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center">
          <p className="font-semibold text-slate-900">Chưa có học viên nào làm placement</p>
          <p className="text-sm text-slate-500 mt-1">Xuất bản đề placement để học viên bắt đầu làm bài.</p>
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-400 border-b border-slate-100">
                <th className="px-4 py-3 font-semibold">Học viên</th>
                <th className="px-4 py-3 font-semibold">Trạng thái</th>
                <th className="px-4 py-3 font-semibold">Đề gần nhất</th>
                <th className="px-4 py-3 font-semibold">Điểm / level</th>
                <th className="px-4 py-3 font-semibold">Thời gian</th>
                <th className="px-4 py-3 font-semibold text-right">Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr
                  key={row.studentId}
                  role="button"
                  tabIndex={0}
                  className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60 cursor-pointer"
                  onClick={() => setSelected(row)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setSelected(row)
                    }
                  }}
                >
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{row.fullName}</p>
                    <p className="text-xs text-slate-400">{row.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn('text-[11px] font-bold px-2.5 py-0.5 rounded-full border', statusStyle[row.status])}>
                      {statusLabel[row.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 max-w-[220px] truncate">{row.assessmentTitle ?? 'Chưa có attempt'}</td>
                  <td className="px-4 py-3">
                    {row.percent !== null ? (
                      <>
                        <span className="tabular-nums font-semibold">{row.percent}%</span>
                        {row.cefrLevel && <span className={cn('ml-2 text-[11px] font-bold px-2 py-0.5 rounded-full border', CEFR_STYLE[row.cefrLevel])}>{row.cefrLevel}</span>}
                      </>
                    ) : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-4 py-3 text-slate-500 text-xs">{row.testedAt ? formatDate(row.testedAt) : '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="ghost" title="Xem chi tiết">
                      <Eye className="w-4 h-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-sm">
              <span className="text-slate-500">
                Trang {overviewQuery.data?.pageNumber}/{totalPages} · {overviewQuery.data?.totalCount} học viên
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Trước
                </Button>
                <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                  Sau
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Detail slide-over */}
      <SlidePanel
        isOpen={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.fullName} — chi tiết placement` : ''}
        width="max-w-md md:max-w-2xl"
      >
        {selected && (
          <div className="p-5 space-y-5">
            {selected.status === 'NotStarted' || selected.status === 'InProgress' ? (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-5 text-center space-y-2">
                <p className="font-bold text-slate-900">{statusLabel[selected.status]}</p>
                <p className="text-sm text-slate-500">
                  {selected.status === 'NotStarted'
                    ? 'Học viên chưa bắt đầu bài Placement gần nhất.'
                    : 'Học viên đã bắt đầu nhưng chưa hoàn thành bài Placement.'}
                </p>
                {selected.assessmentTitle && <p className="text-xs text-slate-400">{selected.assessmentTitle}</p>}
              </div>
            ) : detailQuery.isLoading ? (
              <div className="h-40 bg-slate-200 rounded-2xl animate-pulse" />
            ) : detailQuery.data ? (
              <>
                <div className="text-center space-y-2 rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs">
                  <p className="text-sm text-slate-500 break-words">
                    {selected.fullName} · <span className="break-all">{selected.email}</span>
                  </p>
                  <p className="text-3xl font-black text-slate-900 tabular-nums">
                    {detailQuery.data.totalScore}
                    <span className="text-base font-semibold text-slate-400">/{detailQuery.data.maxScore}</span>
                  </p>
                  <p className="text-sm text-slate-500">Đạt {detailQuery.data.percent}%</p>
                  <span className={cn('inline-block font-black text-base px-4 py-1.5 rounded-full border', CEFR_STYLE[detailQuery.data.cefrLevel])}>
                    {CEFR_LABEL[detailQuery.data.cefrLevel]}
                  </span>
                  <p className="text-xs text-slate-500">
                    {CEFR_DESCRIPTION[detailQuery.data.cefrLevel]}
                  </p>
                </div>
                <div className="space-y-3 rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs">
                  <h4 className="font-bold text-slate-900 text-sm inline-flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4 text-sky-600" /> Điểm theo kỹ năng
                  </h4>
                  {Object.entries(detailQuery.data.skillScores).map(([skillId, s]) => (
                    <div key={skillId} className="space-y-1 min-w-0">
                      <div className="flex justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-700 break-words min-w-0">{skillName(skillId)}</span>
                        <span className="tabular-nums text-slate-500 shrink-0">{s.earned}/{s.max} · {s.percent}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500"
                          style={{ width: `${Math.min(100, s.percent)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-500">Không tải được chi tiết.</p>
            )}

            {historyQuery.data && historyQuery.data.length > 1 && (
              <div className="space-y-2 rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs">
                <h4 className="font-bold text-slate-900 text-sm inline-flex items-center gap-1.5">
                  <History className="w-4 h-4 text-sky-600" /> Lịch sử làm bài ({historyQuery.data.length})
                </h4>
                {historyQuery.data.map((h) => (
                  <div key={h.attemptId} className="flex items-center justify-between gap-2 text-xs rounded-xl border border-slate-200 px-3 py-2 min-w-0">
                    <span className="font-medium text-slate-700 break-words min-w-0">{h.assessmentTitle}</span>
                    <span className="tabular-nums text-slate-500 shrink-0">
                      {h.percent}% · {formatDate(h.testedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2 rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs">
              <h4 className="font-bold text-slate-900 text-sm inline-flex items-center gap-1.5">
                <School className="w-4 h-4 text-sky-600" /> Lớp còn chỗ, đúng trình độ
              </h4>
              {suggestionsQuery.isLoading ? (
                <div className="h-16 bg-slate-200 rounded-xl animate-pulse" />
              ) : (suggestionsQuery.data ?? []).length === 0 ? (
                <p className="text-xs text-slate-500 rounded-xl border border-dashed border-slate-200 p-3 break-words">
                  Không có lớp nào còn chỗ đúng trình độ {detailQuery.data && CEFR_LABEL[detailQuery.data.cefrLevel]}.
                  Xem danh sách lớp ở trang quản lý lớp học.
                </p>
              ) : (
                suggestionsQuery.data!.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 text-xs rounded-xl border border-slate-200 px-3 py-2.5 min-w-0">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800 break-words">{c.name} · {c.courseName}</p>
                      <p className="text-slate-400 break-words">
                        Còn {c.capacity - c.activeEnrollmentsCount}/{c.capacity} chỗ
                        {c.mentorName ? ` · ${c.mentorName}` : ''}
                      </p>
                    </div>
                    <Link to={assessmentRoutes.classes} className="shrink-0">
                      <Button size="sm" variant="outline">Xếp lớp</Button>
                    </Link>
                  </div>
                ))
              )}
              <p className="text-[11px] text-slate-400">
                Gợi ý mang tính tham khảo — quyết định xếp lớp cuối cùng do Coordinator xác nhận.
              </p>
            </div>
          </div>
        )}
      </SlidePanel>
    </div>
  )
}
