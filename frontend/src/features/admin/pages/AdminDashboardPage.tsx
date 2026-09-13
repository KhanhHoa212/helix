import { useNavigate } from 'react-router-dom'
import {
  ShieldAlert,
  Users,
  Database,
  Lock,
  Activity,
  Server,
  ShieldCheck,
  Loader2,
} from 'lucide-react'
import { Button } from '@/components/ui'
import { useAuth } from '@/features/auth'
import { ROUTES } from '@/shared/constants'
import { fromNow } from '@/shared/utils/date'
import { useAdminRoleStats, useUsers } from '../hooks/useUsers'
import { useAuditLogs } from '../hooks/useAuditLogs'
import { formatAuditAction, formatAuditActor, formatAuditIp } from '../utils/auditDisplay'

function formatCount(value: number | undefined): string {
  return typeof value === 'number' ? `${value}` : '…'
}

export function AdminDashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()

  // Live counters share the React Query cache with UserManagementPage (same key prefix).
  const { data: totalData } = useUsers({ pageNumber: 1, pageSize: 1 })
  const { data: pendingData } = useUsers({ status: 'Pending', pageNumber: 1, pageSize: 1 })
  const roleStats = useAdminRoleStats()
  const [studentStats, mentorStats, coordinatorStats, hopeSchoolStats, adminStats] = roleStats

  const totalUsers = totalData?.totalCount
  const pendingUsers = pendingData?.totalCount

  // Live tail of the append-only audit trail (shares cache with AuditLogPage).
  const { data: recentAuditData, isLoading: isAuditLoading } = useAuditLogs({
    pageNumber: 1,
    pageSize: 5,
  })
  const recentLogs = recentAuditData?.items ?? []

  const roleCards = [
    {
      initials: 'ST',
      cardClass: 'bg-amber-50 text-amber-700 border-amber-200',
      title: 'Student (Hope School)',
      subtitle: 'Google SSO',
      count: studentStats.data?.totalCount,
    },
    {
      initials: 'ME',
      cardClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      title: 'Mentor (FPTU Teaching Mentor)',
      subtitle: 'Google SSO (@fpt.edu.vn)',
      count: mentorStats.data?.totalCount,
    },
    {
      initials: 'CO',
      cardClass: 'bg-sky-50 text-sky-700 border-sky-200',
      title: 'Coordinator (FPTU Coordinator)',
      subtitle: 'Google SSO (@fpt.edu.vn)',
      count: coordinatorStats.data?.totalCount,
    },
    {
      initials: 'HS',
      cardClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      title: 'Hope School Representative',
      subtitle: 'Google SSO',
      count: hopeSchoolStats.data?.totalCount,
    },
    {
      initials: 'AD',
      cardClass: 'bg-purple-50 text-purple-700 border-purple-200',
      title: 'System Administrator',
      subtitle: 'Local Credential / MFA',
      count: adminStats.data?.totalCount,
    },
  ]

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-4 h-[2.5px] bg-[#f97316] rounded-full inline-block" />
              <span className="text-xs sm:text-sm font-black tracking-wider text-[#0284c7] uppercase">
                AD-01 · ADMIN CONSOLE
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0a365c] tracking-tight">
              System Administrator: {user?.firstName || 'Admin'}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 font-medium max-w-2xl">
              HELIX platform infrastructure is operating normally. Multi-layer authentication, JWT encryption, and active token rotation are enabled.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0 flex-wrap">
            <Button
              variant="primary"
              onClick={() => navigate(ROUTES.ADMIN_USERS)}
              className="bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold text-xs sm:text-sm px-4 py-2.5 rounded-xl shadow-sm flex items-center gap-2"
            >
              <Users className="w-4 h-4" />
              Manage User Accounts
            </Button>
          </div>
        </div>

        {/* Unified Divider: Short Bold Accent smoothly connecting into Long Light Line */}
        <div className="flex items-center w-full mt-4 sm:mt-5">
          <div className="w-14 sm:w-16 h-[2.5px] bg-[#0a4d7c] rounded-l-full shrink-0" />
          <div className="flex-1 h-[1.5px] bg-sky-200/80 rounded-r-full" />
        </div>
      </div>

      {/* System Status Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Database (PostgreSQL)</span>
            <Database className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">HelixDb_Dev</p>
          <p className="text-[11px] text-emerald-600 font-medium">Migration UP TO DATE</p>
        </div>

        <button
          onClick={() => navigate(ROUTES.ADMIN_USERS)}
          className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1 text-left hover:border-purple-300 hover:shadow-md transition-all"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Total System Users</span>
            <Users className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">{formatCount(totalUsers)} Accounts</p>
          <p className="text-[11px] text-slate-500 font-medium">5 System Roles</p>
        </button>

        <button
          onClick={() => navigate(ROUTES.ADMIN_USERS)}
          className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1 text-left hover:border-amber-300 hover:shadow-md transition-all"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Pending Accounts</span>
            <Activity className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-amber-600">
            {formatCount(pendingUsers)} Students
          </p>
          <p className="text-[11px] text-amber-600 font-medium">Awaiting Coordinator Approval</p>
        </button>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Token Security</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-600">IP Audit ON</p>
          <p className="text-[11px] text-slate-500 font-medium">Auto-revocation active</p>
        </div>
      </div>

      {/* Role Breakdown Table & Audit Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Role Statistics (live counts from /users API) */}
        <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-purple-600" />
              User Distribution by Role
            </h2>
            <button
              onClick={() => navigate(ROUTES.ADMIN_USERS)}
              className="text-xs font-bold text-purple-700 hover:text-purple-900 hover:underline"
            >
              Manage Details →
            </button>
          </div>

          <div className="space-y-2.5">
            {roleCards.map((card) => (
              <button
                key={card.initials}
                onClick={() => navigate(ROUTES.ADMIN_USERS)}
                className="w-full p-3.5 rounded-2xl border border-slate-200 flex items-center justify-between hover:border-purple-300 hover:bg-purple-50/30 transition-colors text-left"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs border ${card.cardClass}`}
                  >
                    {card.initials}
                  </span>
                  <div>
                    <p className="font-bold text-sm text-slate-900">{card.title}</p>
                    <p className="text-xs text-slate-500">{card.subtitle}</p>
                  </div>
                </div>
                <span className="font-black text-sm text-slate-800">
                  {formatCount(card.count)} users
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Security Audit Logs (live tail of the append-only trail) */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-purple-600" />
              Recent Security Audit Logs
            </h2>
            <button
              onClick={() => navigate(ROUTES.ADMIN_AUDIT_LOGS)}
              className="text-xs font-bold text-purple-700 hover:text-purple-900 hover:underline"
            >
              View all →
            </button>
          </div>

          {isAuditLoading ? (
            <div className="p-8 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-5 h-5 text-purple-600 animate-spin" />
              Loading audit trail...
            </div>
          ) : recentLogs.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-300">
              No audit records yet. Rows appear automatically once audited actions run.
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              {recentLogs.map((log) => (
                <button
                  key={log.id}
                  onClick={() => navigate(ROUTES.ADMIN_AUDIT_LOGS)}
                  className="w-full text-left p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1 hover:border-purple-300 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      title={log.action}
                      className="font-bold text-slate-800 truncate"
                    >
                      {formatAuditAction(log.action)}
                    </span>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {fromNow(log.createdAt)}
                    </span>
                  </div>
                  <p className="text-slate-600 truncate">
                    {formatAuditActor(log.actorName, log.actorUserId)}
                    {log.entityName ?? (log.entityType && log.entityId ? `${log.entityType} #${log.entityId}` : log.entityType ?? '')}
                    {log.ipAddress ? ` · ${formatAuditIp(log.ipAddress)}` : ''}
                  </p>
                </button>
              ))}
            </div>
          )}

          <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5" />
            Append-only trail (BR-42) · full view in Audit Logs.
          </p>
        </div>
      </div>
    </div>
  )
}

export default AdminDashboardPage

