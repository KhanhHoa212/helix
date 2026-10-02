import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  GraduationCap,
  Layers,
  School,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import { USER_ROLES, type UserRole } from '../types'

interface RoleDetail {
  label: string
  subtitle: string
  icon: typeof GraduationCap
}

const ROLE_CONFIG: Record<UserRole, RoleDetail> = {
  Student: {
    label: 'Student',
    subtitle: 'Enrolled students',
    icon: GraduationCap,
  },
  Mentor: {
    label: 'Mentor',
    subtitle: 'Instructors & graders',
    icon: UserCheck,
  },
  Coordinator: {
    label: 'Coordinator',
    subtitle: 'Program & class managers',
    icon: Layers,
  },
  Admin: {
    label: 'Administrator',
    subtitle: 'System administrators',
    icon: ShieldCheck,
  },
  HopeSchoolRepresentative: {
    label: 'Hope School Rep',
    subtitle: 'School representatives',
    icon: School,
  },
}

interface RoleFilterDropdownProps {
  value: UserRole | ''
  onChange: (role: UserRole | '') => void
}

export function RoleFilterDropdown({ value, onChange }: RoleFilterDropdownProps) {
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const selectedRole = value ? ROLE_CONFIG[value] : null

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
    }
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  const handleSelect = (role: UserRole | '') => {
    onChange(role)
    setIsOpen(false)
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange('')
    setIsOpen(false)
  }

  return (
    <div className="relative inline-block text-left" ref={containerRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label="Filter by role"
        className={`group flex items-center gap-2 h-[38px] px-2.5 rounded-md border text-xs transition-colors shadow-2xs ${
          value
            ? 'bg-slate-50 border-slate-300 text-slate-900 font-medium'
            : isOpen
              ? 'bg-white border-brand-500 ring-2 ring-brand-500/15 text-slate-800'
              : 'bg-white border-line text-ink hover:border-slate-400 hover:bg-slate-50/60'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="truncate max-w-[130px]">
            {selectedRole ? selectedRole.label : 'All roles'}
          </span>
        </div>

        <div className="flex items-center gap-1 ml-auto shrink-0 pl-0.5">
          {value ? (
            <span
              role="button"
              tabIndex={0}
              onClick={handleClear}
              onKeyDown={(e) => e.key === 'Enter' && handleClear(e as unknown as React.MouseEvent)}
              className="p-0.5 rounded hover:bg-slate-200/80 text-slate-500 hover:text-slate-700 transition-colors"
              title="Clear role filter"
            >
              <X className="w-3 h-3 stroke-[2.5]" />
            </span>
          ) : (
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                isOpen ? 'rotate-180 text-brand-600' : ''
              }`}
            />
          )}
        </div>
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute left-0 top-[calc(100%+4px)] z-50 w-64 rounded-xl border border-slate-200 bg-white shadow-lg p-1 space-y-0.5 animate-in fade-in zoom-in-95 duration-100">
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Filter by Role
          </div>

          {/* Option: All Roles */}
          <button
            type="button"
            onClick={() => handleSelect('')}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
              value === ''
                ? 'bg-brand-50 text-brand-900 font-medium'
                : 'hover:bg-slate-50 text-slate-700'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <div className="text-xs text-slate-900">All Roles</div>
            </div>

            {value === '' && <Check className="w-3.5 h-3.5 text-brand-600 shrink-0 ml-2" />}
          </button>

          {/* Role Options */}
          {USER_ROLES.map((roleKey) => {
            const role = ROLE_CONFIG[roleKey]
            const RoleIcon = role.icon
            const isSelected = roleKey === value

            return (
              <button
                key={roleKey}
                type="button"
                onClick={() => handleSelect(roleKey)}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                  isSelected
                    ? 'bg-brand-50 text-brand-900 font-medium'
                    : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <RoleIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs text-slate-900 truncate">
                      {role.label}
                    </div>
                  </div>
                </div>

                {isSelected && (
                  <Check className="w-3.5 h-3.5 text-brand-600 shrink-0 ml-2" />
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
