using System.Data;
using Helix.Application.Features.RoleMonitoring;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Helix.Infrastructure.Persistence;

public partial class ApplicationDbContext
{
    // One SELECT per function, glued with UNION ALL so a role's whole page costs one round trip. Every block returns
    // the same seven columns (key, waiting, attention, failed, done, stuck, at); RoleMonitoringCounts says what each
    // means per key. Read-only: no token, e-mail body, answer text or error message is selected.
    // $1 now · $2 now − 24 h · $3 now − 7 days · $4 the signed-in user · $5 Vietnam wall-clock now · $6 Vietnam today.
    // Sessions keep their date and times as Vietnam wall-clock values, hence $5/$6; "at" turns them back into UTC.

    /// <summary>The latest attempt of a student on an assignment; older attempts keep their old status.</summary>
    private const string LatestAttempt = """
        NOT EXISTS (SELECT 1 FROM submissions newer
                    WHERE newer.assignment_id = s.assignment_id AND newer.student_id = s.student_id
                      AND newer.attempt_number > s.attempt_number)
        """;

    private const string Submitted = "('submitted', 'late', 'graded', 'returned')";

    private const string HopeStudent = "u.role = 'student' AND u.status <> 'pending'";

    private static string AttendanceSql(string sessionFilter) => $"""
        SELECT 'attendance',
               count(*) FILTER (WHERE s.session_date = $6 AND s.session_date + s.end_time > $5)::int,
               count(*) FILTER (WHERE s.session_date + s.end_time <= $5 AND x.any_record AND NOT x.taken)::int,
               count(*) FILTER (WHERE s.status = 'upcoming' AND s.session_date + s.end_time < $5 - interval '1 hour')::int,
               count(*) FILTER (WHERE s.session_date + s.end_time <= $5 AND x.taken)::int,
               0,
               (min(s.session_date + s.end_time) FILTER (WHERE s.session_date + s.end_time <= $5 AND x.any_record AND NOT x.taken)
                 - interval '7 hours') AT TIME ZONE 'UTC'
        FROM sessions s
        CROSS JOIN LATERAL (
            SELECT EXISTS (SELECT 1 FROM attendance_records r WHERE r.session_id = s.session_id) AS any_record,
                   -- The finalization worker fills missing marks as absent with no recorder; a mentor's mark has one.
                   EXISTS (SELECT 1 FROM attendance_records r WHERE r.session_id = s.session_id AND r.recorded_by IS NOT NULL) AS taken
        ) x
        WHERE s.status <> 'cancelled' AND s.session_date BETWEEN $6 - 7 AND $6 AND {sessionFilter}
        """;

    private static string GradingSql(string filter) => $"""
        SELECT 'grading',
               count(*) FILTER (WHERE s.status IN ('submitted', 'late'))::int,
               count(*) FILTER (WHERE s.status IN ('submitted', 'late') AND s.submitted_at < $1 - interval '3 days')::int,
               0,
               count(*) FILTER (WHERE s.status IN ('graded', 'returned') AND s.updated_at >= $3)::int,
               0,
               min(s.submitted_at) FILTER (WHERE s.status IN ('submitted', 'late'))
        FROM submissions s
        JOIN assignments a ON a.assignment_id = s.assignment_id
        JOIN classes c ON c.class_id = a.class_id
        WHERE {filter} AND (s.status IN ('submitted', 'late') OR s.updated_at >= $3) AND {LatestAttempt}
        """;

    private static string AiFeedbackSql(string filter) => $"""
        SELECT 'aiFeedback',
               count(*) FILTER (WHERE f.generation_status IN ('pending', 'processing'))::int,
               count(*) FILTER (WHERE f.generation_status = 'generated' AND f.review_status = 'pending'
                                  AND s.status IN ('submitted', 'late'))::int,
               count(*) FILTER (WHERE f.generation_status = 'failed' AND f.updated_at >= $2)::int,
               count(*) FILTER (WHERE f.generation_status = 'generated' AND f.generated_at >= $2)::int,
               count(*) FILTER (WHERE f.generation_status = 'processing' AND f.claimed_at < $1 - interval '15 minutes')::int,
               min(f.generated_at) FILTER (WHERE f.generation_status = 'generated' AND f.review_status = 'pending'
                                             AND s.status IN ('submitted', 'late'))
        FROM submission_ai_feedbacks f
        JOIN submissions s ON s.submission_id = f.submission_id
        JOIN assignments a ON a.assignment_id = s.assignment_id
        JOIN classes c ON c.class_id = a.class_id
        WHERE {filter}
          AND (f.generation_status IN ('pending', 'processing')
               OR (f.generation_status = 'generated' AND f.review_status = 'pending')
               OR f.updated_at >= $2)
        """;

    private static string ScheduledSql(string filter) => $"""
        SELECT 'scheduledAssignments',
               count(*) FILTER (WHERE a.status = 'draft' AND a.scheduled_publish_at >= $1 - interval '5 minutes')::int,
               count(*) FILTER (WHERE a.status = 'draft' AND a.scheduled_publish_at < $1 - interval '5 minutes')::int,
               count(*) FILTER (WHERE a.status = 'draft' AND a.schedule_failure IS NOT NULL)::int,
               count(*) FILTER (WHERE a.status <> 'draft' AND a.scheduled_publish_at BETWEEN $2 AND $1)::int,
               0,
               min(a.scheduled_publish_at) FILTER (WHERE a.status = 'draft' AND a.scheduled_publish_at >= $1 - interval '5 minutes')
        FROM assignments a
        JOIN classes c ON c.class_id = a.class_id
        WHERE {filter} AND a.scheduled_publish_at IS NOT NULL AND (a.status = 'draft' OR a.scheduled_publish_at >= $2)
        """;

    private const string ExportsSql = """
        SELECT 'attendanceExports',
               count(*) FILTER (WHERE status IN ('Queued', 'Processing'))::int,
               0,
               count(*) FILTER (WHERE status = 'Failed' AND updated_at >= $2)::int,
               count(*) FILTER (WHERE status = 'Ready' AND updated_at >= $2)::int,
               count(*) FILTER (WHERE status = 'Processing' AND processing_started_at < $1 - interval '10 minutes')::int,
               min(created_at) FILTER (WHERE status IN ('Queued', 'Processing'))
        FROM attendance_exports
        WHERE requested_by = $4 AND (status IN ('Queued', 'Processing') OR updated_at >= $2)
        """;

    private const string CalendarSql = """
        SELECT 'googleCalendar',
               0,
               count(*) FILTER (WHERE needs_reconnect)::int,
               count(*) FILTER (WHERE NOT needs_reconnect AND last_error IS NOT NULL)::int,
               count(*) FILTER (WHERE protected_refresh_token IS NOT NULL)::int,
               count(*) FILTER (WHERE protected_refresh_token IS NOT NULL AND NOT needs_reconnect
                                  AND next_sync_at < $1 - interval '10 minutes')::int,
               max(last_synced_at)
        FROM google_calendar_connections
        WHERE user_id = $4
        """;

    private const string ImportReviewsSql = """
        SELECT 'importReviews',
               count(*) FILTER (WHERE status = 'pending')::int,
               count(*) FILTER (WHERE status = 'pending' AND created_at < $1 - interval '2 days')::int,
               0,
               count(*) FILTER (WHERE status IN ('approved', 'rejected') AND reviewed_at >= $3)::int,
               0,
               min(created_at) FILTER (WHERE status = 'pending')
        FROM import_batches
        WHERE status = 'pending' OR reviewed_at >= $3
        """;

    private const string StudentListsSql = """
        SELECT 'studentLists',
               count(*) FILTER (WHERE status = 'pending')::int,
               count(*) FILTER (WHERE status = 'pending' AND created_at < $1 - interval '2 days')::int,
               count(*) FILTER (WHERE status = 'rejected' AND reviewed_at >= $3)::int,
               count(*) FILTER (WHERE status = 'approved' AND reviewed_at >= $3)::int,
               0,
               min(created_at) FILTER (WHERE status = 'pending')
        FROM import_batches
        WHERE status = 'pending' OR reviewed_at >= $3
        """;

    private const string QuestionBankSql = """
        SELECT 'questionBank',
               count(*) FILTER (WHERE status IN ('Queued', 'Processing'))::int,
               -- Results left in review for over a week were abandoned; only recent ones are still a to-do.
               count(*) FILTER (WHERE status = 'Review' AND updated_at >= $3)::int,
               count(*) FILTER (WHERE status = 'Failed' AND updated_at >= $2)::int,
               count(*) FILTER (WHERE status = 'Completed' AND updated_at >= $2)::int,
               count(*) FILTER (WHERE status = 'Processing' AND lease_until < $1)::int,
               min(created_at) FILTER (WHERE status IN ('Queued', 'Processing'))
        FROM content_jobs
        WHERE status IN ('Queued', 'Processing', 'Review') OR updated_at >= $2
        """;

    private const string StudentAssignmentsSql = $"""
        SELECT 'assignments',
               count(*) FILTER (WHERE a.deadline > $1 AND a.deadline <= $1 + interval '3 days' AND NOT x.submitted)::int,
               count(*) FILTER (WHERE a.deadline <= $1 AND a.deadline > $1 - interval '14 days' AND NOT x.submitted
                                  AND a.allow_late_submission AND a.status IN ('published', 'past_due'))::int,
               count(*) FILTER (WHERE a.deadline <= $1 AND a.deadline > $1 - interval '14 days' AND NOT x.submitted
                                  AND NOT (a.allow_late_submission AND a.status IN ('published', 'past_due')))::int,
               count(*) FILTER (WHERE x.recent)::int,
               0,
               min(a.deadline) FILTER (WHERE a.deadline > $1 AND NOT x.submitted)
        FROM assignments a
        JOIN enrollments e ON e.class_id = a.class_id AND e.student_id = $4 AND e.status = 'active'
        CROSS JOIN LATERAL (
            SELECT EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.assignment_id AND s.student_id = $4
                             AND s.status IN {Submitted}) AS submitted,
                   EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.assignment_id AND s.student_id = $4
                             AND s.submitted_at >= $3) AS recent
        ) x
        WHERE a.status IN ('published', 'past_due', 'closed')
        """;

    private const string StudentAiFeedbackSql = """
        SELECT 'aiFeedback',
               count(*) FILTER (WHERE f.generation_status IN ('pending', 'processing')
                                  OR (f.generation_status = 'generated' AND f.review_status = 'pending'
                                      AND s.status IN ('submitted', 'late')))::int,
               0,
               count(*) FILTER (WHERE f.generation_status = 'failed' AND f.updated_at >= $3)::int,
               count(*) FILTER (WHERE f.review_status = 'approved' AND f.reviewed_at >= $3)::int,
               count(*) FILTER (WHERE f.generation_status = 'processing' AND f.claimed_at < $1 - interval '15 minutes')::int,
               max(f.reviewed_at) FILTER (WHERE f.review_status = 'approved')
        FROM submission_ai_feedbacks f
        JOIN submissions s ON s.submission_id = f.submission_id
        WHERE s.student_id = $4
        """;

    /// <summary>Same limit rule as the class attendance summary: over is more absences than allowed, at is exactly that many.</summary>
    private static string AbsencesSql(string key, string studentFilter, string waiting) => $"""
        SELECT '{key}',
               {waiting},
               count(*) FILTER (WHERE x.max_absences > 0 AND x.absent = x.max_absences)::int,
               count(*) FILTER (WHERE x.max_absences IS NOT NULL AND x.absent > x.max_absences)::int,
               coalesce(sum(x.attended), 0)::int,
               0,
               (max(x.last_absent) - interval '7 hours') AT TIME ZONE 'UTC'
        FROM (
            SELECT e.student_id, e.class_id, p.max_absences,
                   count(r.attendance_id) FILTER (WHERE r.status = 'absent') AS absent,
                   count(r.attendance_id) FILTER (WHERE r.status IN ('present', 'late')) AS attended,
                   max(s.session_date + s.start_time) FILTER (WHERE r.status = 'absent') AS last_absent
            FROM enrollments e
            JOIN users u ON u.user_id = e.student_id
            JOIN classes c ON c.class_id = e.class_id
            LEFT JOIN course_attendance_policies p ON p.course_id = c.course_id
            LEFT JOIN sessions s ON s.class_id = e.class_id AND s.status <> 'cancelled'
            LEFT JOIN attendance_records r ON r.session_id = s.session_id AND r.student_id = e.student_id
            WHERE e.status = 'active' AND {studentFilter}
            GROUP BY e.student_id, e.class_id, p.max_absences
        ) x
        """;

    private const string MissedWorkSql = $"""
        SELECT 'missedWork',
               coalesce(sum(m.missed), 0)::int,
               count(*) FILTER (WHERE m.missed >= 3)::int,
               0,
               (SELECT count(*) FROM submissions s JOIN users u ON u.user_id = s.student_id
                WHERE s.submitted_at >= $3 AND {HopeStudent})::int,
               0,
               NULL::timestamptz
        FROM (
            SELECT e.student_id, count(*) AS missed
            FROM enrollments e
            JOIN users u ON u.user_id = e.student_id AND {HopeStudent}
            JOIN assignments a ON a.class_id = e.class_id AND a.status IN ('published', 'past_due', 'closed')
                               AND a.deadline <= $1 AND a.deadline > $1 - interval '14 days'
            WHERE e.status = 'active'
              AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.assignment_id
                                AND s.student_id = e.student_id AND s.status IN {Submitted})
            GROUP BY e.student_id
        ) m
        """;

    private static string StudentGradingSql => $"""
        SELECT 'grading',
               count(*) FILTER (WHERE s.status IN ('submitted', 'late'))::int,
               0,
               0,
               count(*) FILTER (WHERE s.status IN ('graded', 'returned') AND s.updated_at >= $3)::int,
               0,
               min(s.submitted_at) FILTER (WHERE s.status IN ('submitted', 'late'))
        FROM submissions s
        WHERE s.student_id = $4 AND {LatestAttempt}
        """;

    /// <summary>The statement of one role; internal so a test can check every block is there.</summary>
    internal static string RoleMonitoringSql(RoleMonitoringScope scope)
    {
        string[] blocks = scope switch
        {
            RoleMonitoringScope.Mentor =>
            [
                AttendanceSql("s.mentor_id = $4"), GradingSql("c.mentor_id = $4"), AiFeedbackSql("c.mentor_id = $4"),
                ScheduledSql("c.mentor_id = $4"), ExportsSql, CalendarSql,
            ],
            RoleMonitoringScope.Coordinator =>
            [
                ImportReviewsSql, QuestionBankSql, AttendanceSql("TRUE"), GradingSql("TRUE"), AiFeedbackSql("TRUE"),
                ScheduledSql("TRUE"), ExportsSql, CalendarSql,
            ],
            RoleMonitoringScope.Student =>
            [
                StudentAssignmentsSql, StudentGradingSql, StudentAiFeedbackSql,
                AbsencesSql("absences", "e.student_id = $4", "coalesce(sum(x.absent), 0)::int"), CalendarSql,
            ],
            RoleMonitoringScope.HopeSchool =>
            [
                StudentListsSql,
                AbsencesSql("attendanceRisk", HopeStudent, "count(DISTINCT x.student_id)::int"),
                MissedWorkSql,
            ],
            _ => throw new ArgumentOutOfRangeException(nameof(scope), scope, null),
        };
        return string.Join("\nUNION ALL\n", blocks.Select(block => $"({block})"));
    }

    public async Task<IReadOnlyList<RoleMonitoringCounts>> ReadRoleMonitoringAsync(
        RoleMonitoringScope scope, long userId, DateTimeOffset now, CancellationToken cancellationToken = default)
    {
        var utc = now.ToUniversalTime();
        var local = DateTime.SpecifyKind(utc.UtcDateTime.AddHours(7), DateTimeKind.Unspecified);
        var connection = (NpgsqlConnection)Database.GetDbConnection();
        var opened = connection.State != ConnectionState.Open;
        if (opened) await Database.OpenConnectionAsync(cancellationToken);
        try
        {
            await using var command = new NpgsqlCommand(RoleMonitoringSql(scope), connection) { CommandTimeout = 5 };
            command.Parameters.Add(new NpgsqlParameter { Value = utc });
            command.Parameters.Add(new NpgsqlParameter { Value = utc.AddHours(-24) });
            command.Parameters.Add(new NpgsqlParameter { Value = utc.AddDays(-7) });
            command.Parameters.Add(new NpgsqlParameter { Value = userId });
            command.Parameters.Add(new NpgsqlParameter { Value = local, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Timestamp });
            command.Parameters.Add(new NpgsqlParameter { Value = DateOnly.FromDateTime(local) });

            var rows = new List<RoleMonitoringCounts>();
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                rows.Add(new RoleMonitoringCounts(
                    reader.GetString(0), reader.GetInt32(1), reader.GetInt32(2), reader.GetInt32(3),
                    reader.GetInt32(4), reader.GetInt32(5),
                    reader.IsDBNull(6) ? null : new DateTimeOffset(DateTime.SpecifyKind(reader.GetDateTime(6), DateTimeKind.Utc))));
            }
            return rows;
        }
        finally
        {
            if (opened) await Database.CloseConnectionAsync();
        }
    }
}
