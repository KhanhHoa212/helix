using System.Data;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.RoleMonitoring;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Helix.Infrastructure.Persistence;

public partial class ApplicationDbContext : IRoleMonitoringBatchReader
{
    // The daily trends of the task monitoring page: one SELECT per flow, glued with UNION ALL, each returning
    // (flow, day, first, second) for the days that had activity; RoleMonitoringFlowDto says what the counts mean.
    // Days are Vietnam calendar days. Read-only and counts only.
    // $1 now · $2 start of the first day (UTC) · $3 the signed-in user · $4 Vietnam wall-clock now · $5 Vietnam today.

    private const string TrendDay = "AT TIME ZONE 'Asia/Ho_Chi_Minh')::date";

    private static string GradingTrendSql(string filter) => $"""
        SELECT 'grading', d.day, coalesce(i.n, 0)::int, coalesce(h.n, 0)::int
        FROM trend_days d
        LEFT JOIN (
            SELECT (s.submitted_at {TrendDay} AS day, count(*) AS n
            FROM submissions s
            JOIN assignments a ON a.assignment_id = s.assignment_id
            JOIN classes c ON c.class_id = a.class_id
            WHERE {filter} AND s.submitted_at >= $2 AND s.status IN {Submitted}
            GROUP BY 1
        ) i ON i.day = d.day
        LEFT JOIN (
            -- First grade of a submission only, so a regrade does not count the same work twice.
            SELECT (g.graded_at {TrendDay} AS day, count(*) AS n
            FROM grades g
            JOIN submissions s ON s.submission_id = g.submission_id
            JOIN assignments a ON a.assignment_id = s.assignment_id
            JOIN classes c ON c.class_id = a.class_id
            WHERE {filter} AND g.graded_at >= $2
              AND NOT EXISTS (SELECT 1 FROM grades earlier
                              WHERE earlier.submission_id = g.submission_id
                                AND (earlier.graded_at < g.graded_at
                                     OR (earlier.graded_at = g.graded_at AND earlier.grade_id < g.grade_id)))
            GROUP BY 1
        ) h ON h.day = d.day
        WHERE i.n IS NOT NULL OR h.n IS NOT NULL
        """;

    private static string AttendanceTrendSql(string sessionFilter, int span) => $"""
        SELECT 'attendance', s.session_date,
               count(*)::int,
               count(*) FILTER (WHERE x.taken)::int
        FROM sessions s
        CROSS JOIN LATERAL (
            -- Same rule as the attendance row: the finalization worker's marks have no recorder, a mentor's have one.
            SELECT EXISTS (SELECT 1 FROM attendance_records r
                           WHERE r.session_id = s.session_id AND r.recorded_by IS NOT NULL) AS taken
        ) x
        WHERE s.status <> 'cancelled' AND s.session_date BETWEEN $5 - {span} AND $5
          AND s.session_date + s.end_time <= $4 AND {sessionFilter}
        GROUP BY s.session_date
        """;

    private static string HopeAttendanceTrendSql(int span) => $"""
        SELECT 'attendance', s.session_date,
               count(*) FILTER (WHERE r.status IN ('present', 'late'))::int,
               count(*) FILTER (WHERE r.status = 'absent')::int
        FROM sessions s
        JOIN classes c ON c.class_id = s.class_id
        JOIN courses co ON co.course_id = c.course_id
        JOIN programs pr ON pr.program_id = co.program_id
        JOIN attendance_records r ON r.session_id = s.session_id
        JOIN users u ON u.user_id = r.student_id
        WHERE s.status <> 'cancelled' AND s.session_date BETWEEN $5 - {span} AND $5
          AND {HopeVisibleClassFilter} AND {HopeStudent}
        GROUP BY s.session_date
        """;

    private const string HopeSubmissionsTrendSql = $"""
        SELECT 'submissions', d.day, coalesce(i.n, 0)::int, coalesce(m.n, 0)::int
        FROM trend_days d
        LEFT JOIN (
            SELECT (s.submitted_at {TrendDay} AS day, count(*) AS n
            FROM submissions s
            JOIN assignments a ON a.assignment_id = s.assignment_id
            JOIN classes c ON c.class_id = a.class_id
            JOIN courses co ON co.course_id = c.course_id
            JOIN programs pr ON pr.program_id = co.program_id
            JOIN users u ON u.user_id = s.student_id
            WHERE s.submitted_at >= $2 AND s.status IN {Submitted} AND {HopeVisibleClassFilter} AND {HopeStudent}
            GROUP BY 1
        ) i ON i.day = d.day
        LEFT JOIN (
            SELECT (a.deadline {TrendDay} AS day, count(*) AS n
            FROM enrollments e
            JOIN users u ON u.user_id = e.student_id AND {HopeStudent}
            JOIN classes c ON c.class_id = e.class_id
            JOIN courses co ON co.course_id = c.course_id
            JOIN programs pr ON pr.program_id = co.program_id
            JOIN assignments a ON a.class_id = e.class_id AND a.status IN ('published', 'past_due', 'closed')
                               AND a.deadline >= $2 AND a.deadline <= $1
            WHERE e.status = 'active' AND {HopeVisibleClassFilter}
              AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.assignment_id
                                AND s.student_id = e.student_id AND s.status IN {Submitted})
            GROUP BY 1
        ) m ON m.day = d.day
        WHERE i.n IS NOT NULL OR m.n IS NOT NULL
        """;

    /// <summary>The trend statement of one role, or null for a role without trends; internal so a test can read it.</summary>
    internal static string? RoleMonitoringTrendSql(RoleMonitoringScope scope, int days = RoleMonitoringPolicy.TrendDays)
    {
        var span = Math.Max(1, days) - 1;
        string[] blocks = scope switch
        {
            RoleMonitoringScope.Mentor => [GradingTrendSql("c.mentor_id = $3"), AttendanceTrendSql("s.mentor_id = $3", span)],
            RoleMonitoringScope.Coordinator => [GradingTrendSql("TRUE"), AttendanceTrendSql("TRUE", span)],
            RoleMonitoringScope.HopeSchool => [HopeAttendanceTrendSql(span), HopeSubmissionsTrendSql],
            _ => [],
        };
        if (blocks.Length == 0) return null;
        return $"""
            WITH trend_days AS (SELECT ($5::date - g) AS day FROM generate_series(0, {span}) g)
            {string.Join("\nUNION ALL\n", blocks.Select(block => $"({block})"))}
            """;
    }

    public async Task<IReadOnlyList<RoleMonitoringTrendCounts>> ReadRoleMonitoringTrendAsync(
        RoleMonitoringScope scope, long userId, DateTimeOffset now, int days, CancellationToken cancellationToken = default)
    {
        var sql = RoleMonitoringTrendSql(scope, days);
        if (sql is null) return [];

        var utc = now.ToUniversalTime();
        var local = DateTime.SpecifyKind(utc.UtcDateTime.AddHours(7), DateTimeKind.Unspecified);
        var today = DateOnly.FromDateTime(local);
        var firstDayStart = new DateTimeOffset(today.AddDays(1 - days).ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(7));
        var connection = (NpgsqlConnection)Database.GetDbConnection();
        var opened = connection.State != ConnectionState.Open;
        if (opened) await Database.OpenConnectionAsync(cancellationToken);
        try
        {
            await using var command = new NpgsqlCommand(sql, connection) { CommandTimeout = 5 };
            command.Parameters.Add(new NpgsqlParameter { Value = utc });
            command.Parameters.Add(new NpgsqlParameter { Value = firstDayStart.ToUniversalTime() });
            command.Parameters.Add(new NpgsqlParameter { Value = userId });
            command.Parameters.Add(new NpgsqlParameter { Value = local, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Timestamp });
            command.Parameters.Add(new NpgsqlParameter { Value = today });

            var rows = new List<RoleMonitoringTrendCounts>();
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                rows.Add(new RoleMonitoringTrendCounts(
                    reader.GetString(0), reader.GetFieldValue<DateOnly>(1), reader.GetInt32(2), reader.GetInt32(3)));
            }
            return rows;
        }
        finally
        {
            if (opened) await Database.CloseConnectionAsync();
        }
    }

    public async Task<(IReadOnlyList<RoleMonitoringCounts> Counts, IReadOnlyList<RoleMonitoringTrendCounts> Trend)>
        ReadRoleMonitoringWithTrendAsync(
            RoleMonitoringScope scope, long userId, DateTimeOffset now, int days, CancellationToken cancellationToken = default)
    {
        var trendSql = RoleMonitoringTrendSql(scope, days);
        if (trendSql is null)
            return (await ReadRoleMonitoringAsync(scope, userId, now, cancellationToken), []);

        var utc = now.ToUniversalTime();
        var local = DateTime.SpecifyKind(utc.UtcDateTime.AddHours(7), DateTimeKind.Unspecified);
        var today = DateOnly.FromDateTime(local);
        var firstDayStart = new DateTimeOffset(today.AddDays(1 - days).ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(7));
        var connection = (NpgsqlConnection)Database.GetDbConnection();
        var opened = connection.State != ConnectionState.Open;
        if (opened) await Database.OpenConnectionAsync(cancellationToken);
        try
        {
            await using var batch = new NpgsqlBatch(connection) { Timeout = 5 };

            var countsCmd = new NpgsqlBatchCommand(RoleMonitoringSql(scope));
            countsCmd.Parameters.Add(new NpgsqlParameter { Value = utc });
            countsCmd.Parameters.Add(new NpgsqlParameter { Value = utc.AddHours(-24) });
            countsCmd.Parameters.Add(new NpgsqlParameter { Value = utc.AddDays(-7) });
            countsCmd.Parameters.Add(new NpgsqlParameter { Value = userId });
            countsCmd.Parameters.Add(new NpgsqlParameter { Value = local, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Timestamp });
            countsCmd.Parameters.Add(new NpgsqlParameter { Value = today });
            batch.BatchCommands.Add(countsCmd);

            var trendCmd = new NpgsqlBatchCommand(trendSql);
            trendCmd.Parameters.Add(new NpgsqlParameter { Value = utc });
            trendCmd.Parameters.Add(new NpgsqlParameter { Value = firstDayStart.ToUniversalTime() });
            trendCmd.Parameters.Add(new NpgsqlParameter { Value = userId });
            trendCmd.Parameters.Add(new NpgsqlParameter { Value = local, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Timestamp });
            trendCmd.Parameters.Add(new NpgsqlParameter { Value = today });
            batch.BatchCommands.Add(trendCmd);

            var counts = new List<RoleMonitoringCounts>();
            var trend = new List<RoleMonitoringTrendCounts>();
            await using var reader = await batch.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                counts.Add(new RoleMonitoringCounts(
                    reader.GetString(0), reader.GetInt32(1), reader.GetInt32(2), reader.GetInt32(3),
                    reader.GetInt32(4), reader.GetInt32(5),
                    reader.IsDBNull(6) ? null : new DateTimeOffset(DateTime.SpecifyKind(reader.GetDateTime(6), DateTimeKind.Utc))));
            }
            if (await reader.NextResultAsync(cancellationToken))
            {
                while (await reader.ReadAsync(cancellationToken))
                {
                    trend.Add(new RoleMonitoringTrendCounts(
                        reader.GetString(0), reader.GetFieldValue<DateOnly>(1), reader.GetInt32(2), reader.GetInt32(3)));
                }
            }
            return (counts, trend);
        }
        finally
        {
            if (opened) await Database.CloseConnectionAsync();
        }
    }
}
