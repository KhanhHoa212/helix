import React, { useState, useEffect } from 'react'
import type { ScheduleSlot } from '../types'
import { Clock, Calendar, Copy, Trash2, Plus, Sparkles, AlertCircle } from 'lucide-react'

interface ScheduleConfiguratorProps {
  slots: ScheduleSlot[]
  onChange: (slots: ScheduleSlot[], summaryPattern: string) => void
  disabled?: boolean
}

const DAYS = [
  { label: 'Thứ 2', short: 'T2', value: 1, sortOrder: 1 },
  { label: 'Thứ 3', short: 'T3', value: 2, sortOrder: 2 },
  { label: 'Thứ 4', short: 'T4', value: 3, sortOrder: 3 },
  { label: 'Thứ 5', short: 'T5', value: 4, sortOrder: 4 },
  { label: 'Thứ 6', short: 'T6', value: 5, sortOrder: 5 },
  { label: 'Thứ 7', short: 'T7', value: 6, sortOrder: 6 },
  { label: 'Chủ Nhật', short: 'CN', value: 0, sortOrder: 7 },
]

export function formatSlotsToPattern(slots: ScheduleSlot[]): string {
  if (!slots || slots.length === 0) return ''

  const sorted = [...slots].sort((a, b) => {
    const orderA = DAYS.find((d) => d.value === a.dayOfWeek)?.sortOrder ?? 8
    const orderB = DAYS.find((d) => d.value === b.dayOfWeek)?.sortOrder ?? 8
    return orderA - orderB
  })

  // Group by time window
  const groups: { [key: string]: number[] } = {}
  sorted.forEach((s) => {
    const key = `${s.startTime} - ${s.endTime}`
    if (!groups[key]) groups[key] = []
    groups[key].push(s.dayOfWeek)
  })

  return Object.entries(groups)
    .map(([timeRange, dayList]) => {
      const daysStr = dayList
        .map((day) => DAYS.find((d) => d.value === day)?.short || `T${day}`)
        .join(', ')
      return `${daysStr} (${timeRange})`
    })
    .join(', ')
}

export function ScheduleConfigurator({
  slots,
  onChange,
  disabled = false,
}: ScheduleConfiguratorProps) {
  // Determine initial mode: if all slots have identical start/end time, default to 'uniform', else 'custom'
  const isAllSameTime =
    slots.length <= 1 ||
    slots.every(
      (s) => s.startTime === slots[0].startTime && s.endTime === slots[0].endTime
    )

  const [mode, setMode] = useState<'uniform' | 'custom'>(isAllSameTime ? 'uniform' : 'custom')
  const [uniformStartTime, setUniformStartTime] = useState(
    slots.length > 0 ? slots[0].startTime : '18:00'
  )
  const [uniformEndTime, setUniformEndTime] = useState(
    slots.length > 0 ? slots[0].endTime : '19:30'
  )

  // Sync mode if slots change from outside with different times
  useEffect(() => {
    if (slots.length > 1) {
      const allSame = slots.every(
        (s) => s.startTime === slots[0].startTime && s.endTime === slots[0].endTime
      )
      if (!allSame) {
        setMode('custom')
      }
    }
  }, [slots])

  const handleToggleDayUniform = (dayValue: number) => {
    const exists = slots.some((s) => s.dayOfWeek === dayValue)
    let newSlots: ScheduleSlot[]
    if (exists) {
      newSlots = slots.filter((s) => s.dayOfWeek !== dayValue)
    } else {
      newSlots = [
        ...slots,
        {
          dayOfWeek: dayValue,
          startTime: uniformStartTime,
          endTime: uniformEndTime,
        },
      ]
    }
    onChange(newSlots, formatSlotsToPattern(newSlots))
  }

  const handleUniformTimeChange = (newStart: string, newEnd: string) => {
    setUniformStartTime(newStart)
    setUniformEndTime(newEnd)
    const newSlots = slots.map((s) => ({
      ...s,
      startTime: newStart,
      endTime: newEnd,
    }))
    onChange(newSlots, formatSlotsToPattern(newSlots))
  }

  const handleSlotTimeChange = (dayValue: number, field: 'startTime' | 'endTime', value: string) => {
    const newSlots = slots.map((s) =>
      s.dayOfWeek === dayValue ? { ...s, [field]: value } : s
    )
    onChange(newSlots, formatSlotsToPattern(newSlots))
  }

  const handleApplyToAllDays = (sourceSlot: ScheduleSlot) => {
    const newSlots = slots.map((s) => ({
      ...s,
      startTime: sourceSlot.startTime,
      endTime: sourceSlot.endTime,
    }))
    setUniformStartTime(sourceSlot.startTime)
    setUniformEndTime(sourceSlot.endTime)
    onChange(newSlots, formatSlotsToPattern(newSlots))
  }

  const handleAddDayCustom = (dayValue: number) => {
    const defaultStart = slots.length > 0 ? slots[0].startTime : '18:00'
    const defaultEnd = slots.length > 0 ? slots[0].endTime : '19:30'
    const newSlots = [
      ...slots,
      {
        dayOfWeek: dayValue,
        startTime: defaultStart,
        endTime: defaultEnd,
      },
    ]
    onChange(newSlots, formatSlotsToPattern(newSlots))
  }

  const handleRemoveDay = (dayValue: number) => {
    const newSlots = slots.filter((s) => s.dayOfWeek !== dayValue)
    onChange(newSlots, formatSlotsToPattern(newSlots))
  }

  // Sorted slots for display
  const sortedSlots = [...slots].sort((a, b) => {
    const orderA = DAYS.find((d) => d.value === a.dayOfWeek)?.sortOrder ?? 8
    const orderB = DAYS.find((d) => d.value === b.dayOfWeek)?.sortOrder ?? 8
    return orderA - orderB
  })

  const previewPattern = formatSlotsToPattern(slots)

  // Validation
  const hasInvalidTime = slots.some((s) => s.startTime && s.endTime && s.startTime >= s.endTime)

  return (
    <div className="space-y-3.5 bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200">
      {/* Header & Mode Switcher */}
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-blue-600" />
          Cấu hình lịch học trong tuần
        </label>

        <div className="flex items-center bg-slate-200/80 p-0.5 rounded-xl text-[11px] font-semibold">
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setMode('uniform')
              // When switching back to uniform, harmonize times
              if (slots.length > 0) {
                handleUniformTimeChange(uniformStartTime, uniformEndTime)
              }
            }}
            className={`px-2.5 py-1 rounded-lg transition-all ${
              mode === 'uniform'
                ? 'bg-white text-blue-600 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Cùng khung giờ
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setMode('custom')}
            className={`px-2.5 py-1 rounded-lg transition-all ${
              mode === 'custom'
                ? 'bg-white text-blue-600 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Giờ riêng từng ngày
          </button>
        </div>
      </div>

      {/* Mode 1: Uniform Schedule */}
      {mode === 'uniform' && (
        <div className="space-y-3">
          <div className="space-y-1">
            <span className="text-[11px] text-slate-500 font-medium">Chọn các thứ học:</span>
            <div className="grid grid-cols-7 gap-1">
              {DAYS.map((day) => {
                const isSelected = slots.some((s) => s.dayOfWeek === day.value)
                return (
                  <button
                    type="button"
                    key={day.value}
                    disabled={disabled}
                    onClick={() => handleToggleDayUniform(day.value)}
                    className={`py-1.5 text-xs font-bold rounded-xl border transition-all ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {day.short}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 bg-white p-2.5 rounded-xl border border-slate-200/80">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                <Clock className="w-3 h-3 text-blue-500" /> Giờ bắt đầu
              </label>
              <input
                type="time"
                disabled={disabled}
                value={uniformStartTime}
                onChange={(e) => handleUniformTimeChange(e.target.value, uniformEndTime)}
                className="w-full text-xs rounded-lg border border-slate-200 p-2 bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 font-semibold"
                required
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                <Clock className="w-3 h-3 text-blue-500" /> Giờ kết thúc
              </label>
              <input
                type="time"
                disabled={disabled}
                value={uniformEndTime}
                onChange={(e) => handleUniformTimeChange(uniformStartTime, e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 p-2 bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 font-semibold"
                required
              />
            </div>
          </div>
        </div>
      )}

      {/* Mode 2: Custom Schedule Per Day */}
      {mode === 'custom' && (
        <div className="space-y-2.5">
          {sortedSlots.length === 0 ? (
            <div className="p-4 text-center bg-white rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
              Chưa chọn ngày học nào. Vui lòng bấm vào các thứ bên dưới để thêm lịch học.
            </div>
          ) : (
            <div className="space-y-1.5">
              {sortedSlots.map((slot) => {
                const dayMeta = DAYS.find((d) => d.value === slot.dayOfWeek)
                const isInvalid = slot.startTime >= slot.endTime
                return (
                  <div
                    key={slot.dayOfWeek}
                    className={`flex items-center justify-between gap-2 p-2 rounded-xl bg-white border ${
                      isInvalid ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200'
                    }`}
                  >
                    <span className="text-xs font-bold text-slate-900 w-16 px-2 py-1 rounded-lg bg-blue-50 text-blue-700 text-center shrink-0">
                      {dayMeta?.label || `Thứ ${slot.dayOfWeek}`}
                    </span>

                    <div className="flex items-center gap-1.5 flex-1">
                      <input
                        type="time"
                        disabled={disabled}
                        value={slot.startTime}
                        onChange={(e) =>
                          handleSlotTimeChange(slot.dayOfWeek, 'startTime', e.target.value)
                        }
                        className="w-full text-xs rounded-lg border border-slate-200 p-1.5 bg-slate-50 focus:bg-white font-semibold"
                        required
                      />
                      <span className="text-xs text-slate-400 font-bold">→</span>
                      <input
                        type="time"
                        disabled={disabled}
                        value={slot.endTime}
                        onChange={(e) =>
                          handleSlotTimeChange(slot.dayOfWeek, 'endTime', e.target.value)
                        }
                        className="w-full text-xs rounded-lg border border-slate-200 p-1.5 bg-slate-50 focus:bg-white font-semibold"
                        required
                      />
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => handleApplyToAllDays(slot)}
                        title="Áp dụng khung giờ này cho tất cả các ngày khác"
                        className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => handleRemoveDay(slot.dayOfWeek)}
                        title="Xóa ngày này"
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Quick add unselected days */}
          <div className="pt-1">
            <span className="text-[11px] text-slate-500 font-medium block mb-1">
              Thêm ngày học khác:
            </span>
            <div className="flex flex-wrap gap-1">
              {DAYS.filter((d) => !slots.some((s) => s.dayOfWeek === d.value)).map((day) => (
                <button
                  type="button"
                  key={day.value}
                  disabled={disabled}
                  onClick={() => handleAddDayCustom(day.value)}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white border border-slate-200 text-slate-700 hover:border-blue-500 hover:text-blue-600 transition-all flex items-center gap-1"
                >
                  <Plus className="w-3 h-3 text-slate-400" />
                  {day.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Validation Warning */}
      {hasInvalidTime && (
        <div className="flex items-center gap-1.5 text-xs text-rose-600 font-semibold bg-rose-50 p-2 rounded-xl border border-rose-200">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Giờ bắt đầu phải trước giờ kết thúc ở tất cả các ngày học.</span>
        </div>
      )}

      {/* Live Preview Box */}
      <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-100 flex items-start gap-2">
        <Sparkles className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <div className="space-y-0.5 flex-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-blue-900">Xem trước lịch hiển thị:</span>
            {slots.length > 0 && (
              <span className="text-[10px] font-bold bg-blue-200/80 text-blue-800 px-1.5 py-0.5 rounded-md">
                {slots.length} buổi / tuần
              </span>
            )}
          </div>
          <p className="text-xs font-bold text-slate-800">
            {previewPattern || 'Chưa thiết lập lịch học'}
          </p>
        </div>
      </div>
    </div>
  )
}
