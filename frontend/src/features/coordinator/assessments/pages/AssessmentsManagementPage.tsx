import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  ClipboardList,
  Plus,
  Eye,
  Send,
  Archive,
  AlertCircle,
  RotateCcw,
} from 'lucide-react'
import { Button, Card, ConfirmDialog, Input } from '@/components/ui'
import { assessmentAdminApi } from '../api/assessmentAdminApi'
import { getApiErrorMessage } from '@/shared/api/getApiErrorMessage'
import { ROUTES } from '@/shared/constants'
import { formatDate } from '@/shared/utils/date'
import { cn } from '@/shared/utils'
import type { AdminAssessmentDto, AssessmentPurpose, AssessmentStatus } from '../types'

const STATUS_STYLE: Record<string, string> = {
  Draft: 'bg-slate-100 text-slate-700 border-slate-200',
  Published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Archived: 'bg-amber-50 text-amber-700 border-amber-200',
}

export function AssessmentsManagementPage() {
  const queryClient = useQueryClient()
  const [purpose, setPurpose] = useState<AssessmentPurpose | 'All'>('Placement')
  const [status, setStatus] = useState<AssessmentStatus | 'All'>('All')
  const [showCreate, setShowCreate] = useState(false)
  const [confirm, setConfirm] = useState<{ action: 'publish' | 'archive'; item: AdminAssessmentDto } | null>(null)

  // Create form state
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [bankId, setBankId] = useState<number | ''>('')
  const [timeLimit, setTimeLimit] = useState(30)
  const [elementary, setElementary] = useState(40)
  const [intermediate, setIntermediate] = useState(70)
  const [deadline, setDeadline] = useState('')

  const listQuery = useQuery({
    queryKey: ['coord-assessments', purpose, status],
    queryFn: () =>
      assessmentAdminApi.getAssessments({
        purpose: purpose === 'All' ? undefined : purpose,
        status: status === 'All' ? undefined : status,
        pageNumber: 1,
        pageSize: 50,
      }),
  })

  const banksQuery = useQuery({
    queryKey: ['coord-banks', 'Placement'],
    queryFn: () => assessmentAdminApi.getBanks('Placement'),
    enabled: showCreate,
  })

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['coord-assessments'] })

  const createMutation = useMutation({
    mutationFn: () =>
      assessmentAdminApi.create({
        title,
        description: description.trim() || null,
        purpose: 'Placement',
        bankId: Number(bankId),
        timeLimitMinutes: timeLimit,
        maxAttempts: 1,
        elementaryThreshold: elementary,
        intermediateThreshold: intermediate,
        isStaged: false,
        branchThreshold: 50,
        deadline: deadline ? new Date(deadline).toISOString() : null,
      }),
    onSuccess: () => {
      toast.success('Đã tạo đề thi mới.')
      setShowCreate(false)
      setTitle('')
      setDescription('')
      setBankId('')
      setDeadline('')
      invalidate()
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Tạo đề thất bại.')),
  })

  const statusMutation = useMutation({
    mutationFn: (c: { action: 'publish' | 'archive'; item: AdminAssessmentDto }) =>
      c.action === 'publish'
        ? assessmentAdminApi.publish(c.item.id, c.item.updatedAt)
        : assessmentAdminApi.archive(c.item.id, c.item.updatedAt),
    onSuccess: (_, c) => {
      toast.success(c.action === 'publish' ? 'Đã xuất bản đề thi.' : 'Đã lưu trữ đề thi.')
      setConfirm(null)
      invalidate()
    },
    onError: (e: unknown) => {
      setConfirm(null)
      toast.error(getApiErrorMessage(e, 'Đổi trạng thái thất bại.'))
    },
  })

  const items = listQuery.data?.items ?? []

  return (
    <div className="space-y-6 animate-in fade-in duration-200 text-left">
      <div className="rounded-3xl bg-white border border-slate-200/90 p-6 sm:p-8 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-600 block">
            Đánh giá năng lực
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
            <ClipboardList className="w-7 h-7 text-sky-600" /> Ngân hàng đề thi
          </h1>
          <p className="text-sm text-slate-500">
            Quản lý đề Placement, xuất bản để học viên làm bài.
          </p>
        </div>
        <Button leadingIcon={<Plus className="w-4 h-4" />} onClick={() => setShowCreate(true)}>
          Tạo đề mới
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['Placement', 'ClassTest', 'All'] as const).map((p) => (
          <button
            key={p}
            onClick={() => setPurpose(p)}
            className={cn(
              'px-3 py-1.5 rounded-full text-xs font-semibold border',
              purpose === p
                ? 'bg-sky-600 text-white border-sky-600'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            )}
          >
            {p === 'All' ? 'Tất cả' : p}
          </button>
        ))}
        <span className="w-px bg-slate-200 mx-1" />
        {(['All', 'Draft', 'Published', 'Archived'] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={cn(
              'px-3 py-1.5 rounded-full text-xs font-semibold border',
              status === s
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            )}
          >
            {s === 'All' ? 'Mọi trạng thái' : s}
          </button>
        ))}
      </div>

      {listQuery.isLoading ? (
        <div className="h-48 bg-slate-200 rounded-3xl animate-pulse" />
      ) : listQuery.isError ? (
        <div className="rounded-3xl bg-white border border-red-200 p-8 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <p className="font-semibold text-slate-900">Không tải được danh sách đề</p>
          <Button variant="outline" onClick={() => listQuery.refetch()}>
            <RotateCcw className="w-4 h-4" /> Thử lại
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center">
          <p className="font-semibold text-slate-900">Chưa có đề thi nào</p>
          <p className="text-sm text-slate-500 mt-1">Bấm “Tạo đề mới” để bắt đầu.</p>
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-400 border-b border-slate-100">
                <th className="px-4 py-3 font-semibold">Đề thi</th>
                <th className="px-4 py-3 font-semibold">Trạng thái</th>
                <th className="px-4 py-3 font-semibold">Số câu</th>
                <th className="px-4 py-3 font-semibold">Cập nhật</th>
                <th className="px-4 py-3 font-semibold text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <Link
                      to={`${ROUTES.COORDINATOR_ASSESSMENTS}/${a.id}`}
                      className="font-semibold text-sky-700 hover:underline"
                    >
                      {a.title}
                    </Link>
                    <p className="text-xs text-slate-400">
                      {a.purpose} · {a.timeLimitMinutes} phút · {a.maxAttempts} lượt
                      {a.isStaged ? ' · Phân chặng' : ''}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn('text-[11px] font-bold px-2.5 py-0.5 rounded-full border', STATUS_STYLE[a.status])}>
                      {a.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 tabular-nums">{a.questionCount}</td>
                  <td className="px-4 py-3 text-slate-500 text-xs">{formatDate(a.updatedAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <Link to={`${ROUTES.COORDINATOR_ASSESSMENTS}/${a.id}`}>
                        <Button size="sm" variant="ghost" title="Xem chi tiết">
                          <Eye className="w-4 h-4" />
                        </Button>
                      </Link>
                      {a.status === 'Draft' && (
                        <Button
                          size="sm"
                          variant="outline"
                          title="Xuất bản"
                          onClick={() => setConfirm({ action: 'publish', item: a })}
                        >
                          <Send className="w-4 h-4" />
                        </Button>
                      )}
                      {a.status !== 'Archived' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Lưu trữ"
                          onClick={() => setConfirm({ action: 'archive', item: a })}
                        >
                          <Archive className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setShowCreate(false)}>
          <div
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-slate-900">Tạo đề Placement mới</h2>
            <Input
              label="Tiêu đề đề thi"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Placement Test - Oct 2026"
            />
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 tracking-wide" htmlFor="placement-description">
                Hướng dẫn / mô tả
              </label>
              <textarea
                id="placement-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="Mục đích, đối tượng và lưu ý cho học viên…"
                className="block w-full rounded-xl border border-slate-300 bg-white py-2.5 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-3 focus:ring-sky-500/15"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-700">Ngân hàng câu hỏi</label>
              <select
                value={bankId}
                onChange={(e) => setBankId(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              >
                <option value="">— Chọn bank —</option>
                {(banksQuery.data ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {b.isLocked ? '(đã khóa)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Input label="Phút" type="number" value={String(timeLimit)} onChange={(e) => setTimeLimit(Number(e.target.value))} />
              <Input label="Ngưỡng Elementary %" type="number" value={String(elementary)} onChange={(e) => setElementary(Number(e.target.value))} />
              <Input label="Ngưỡng Intermediate %" type="number" value={String(intermediate)} onChange={(e) => setIntermediate(Number(e.target.value))} />
            </div>
            <Input
              label="Hạn làm bài (tuỳ chọn)"
              type="datetime-local"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              hint="Để trống nếu bài không có hạn đóng."
            />
            <p className="text-xs text-slate-400">
              Placement gồm một bộ câu hỏi cố định, mặc định 1 lượt duy nhất. Thêm câu hỏi ở màn chi tiết sau khi tạo.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowCreate(false)}>Hủy</Button>
              <Button
                isLoading={createMutation.isPending}
                disabled={!title.trim() || bankId === ''}
                onClick={() => createMutation.mutate()}
              >
                Tạo đề
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirm !== null}
        title={confirm?.action === 'publish' ? 'Xuất bản đề thi?' : 'Lưu trữ đề thi?'}
        description={
          confirm?.action === 'publish'
            ? 'Đề phải có ít nhất 1 câu hỏi. Sau khi xuất bản, học viên sẽ thấy đề này.'
            : 'Đề lưu trữ sẽ không còn hiển thị cho học viên.'
        }
        confirmLabel={confirm?.action === 'publish' ? 'Xuất bản' : 'Lưu trữ'}
        tone={confirm?.action === 'publish' ? 'primary' : 'warning'}
        isPending={statusMutation.isPending}
        onConfirm={() => confirm && statusMutation.mutate(confirm)}
        onClose={() => setConfirm(null)}
      />
    </div>
  )
}
