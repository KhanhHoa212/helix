using System.Data;
using System.Data.Common;
using System.Text.Json;
using Helix.Application.Features.SystemMonitoring;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Helix.Infrastructure.Persistence;

public partial class ApplicationDbContext
{
    /// <summary>
    /// Every number is a scalar subquery over an index the queue already has, so the whole page costs one round trip
    /// (the shared database is ~85 ms away; ten separate counts would take about a second). Read-only.
    /// Raw error text never leaves the database: e-mail errors are classified into short codes here, because
    /// SMTP messages can contain the recipient's address. The e-mail body (activation links) and every token
    /// column are never selected.
    /// The last three columns are the database's own size and connection use, which decide when the plan runs out:
    /// connections count every client of the server (pooler and other apps included) against what it accepts.
    /// $1 now · $2 now − 24 h · $3 start of today (Vietnam) · $4 start of the day six days ago (Vietnam).
    /// </summary>
    private const string SystemMonitoringSql = """
        WITH security AS (
            SELECT action, created_at
            FROM audit_logs
            WHERE created_at >= $4
              AND action IN ('Auth.LoginSucceeded', 'Auth.LoginFailed', 'Auth.AccountLocked',
                             'Auth.RefreshTokenReuse', 'Auth.PasswordReset')
        ),
        email_failure AS (
            SELECT updated_at,
                   CASE
                       WHEN last_error LIKE 'Expired%' THEN 'Expired'
                       WHEN last_error ILIKE '%timed out%' OR last_error ILIKE '%timeout%' THEN 'Timeout'
                       WHEN last_error ILIKE '%auth%' OR last_error ILIKE '%credential%' OR last_error LIKE '%535%' THEN 'SmtpAuth'
                       WHEN last_error ILIKE '%connect%' OR last_error ILIKE '%socket%' OR last_error ILIKE '%host%' THEN 'SmtpConnection'
                       ELSE 'SmtpRejected'
                   END AS kind
            FROM outbox_email_jobs
            WHERE status = 'failed'
            ORDER BY updated_at DESC
            LIMIT 8
        ),
        email_agg AS (
            SELECT
                count(*) FILTER (WHERE status IN ('pending', 'processing'))::int AS waiting,
                min(created_at) FILTER (WHERE status IN ('pending', 'processing')) AS oldest,
                count(*) FILTER (WHERE status = 'failed' AND updated_at >= $2)::int AS failed,
                count(*) FILTER (WHERE status = 'sent' AND sent_at >= $2)::int AS sent
            FROM outbox_email_jobs
            WHERE status IN ('pending', 'processing')
               OR (status = 'failed' AND updated_at >= $2)
               OR (status = 'sent' AND sent_at >= $2)
        ),
        ai_agg AS (
            SELECT
                count(*) FILTER (WHERE generation_status IN ('pending', 'processing'))::int AS waiting,
                min(created_at) FILTER (WHERE generation_status IN ('pending', 'processing')) AS oldest,
                count(*) FILTER (WHERE generation_status = 'failed' AND updated_at >= $2)::int AS failed,
                count(*) FILTER (WHERE generation_status = 'generated' AND generated_at >= $2)::int AS generated,
                count(*) FILTER (WHERE generation_status = 'processing' AND claimed_at < $1 - interval '15 minutes')::int AS stuck
            FROM submission_ai_feedbacks
            WHERE generation_status IN ('pending', 'processing')
               OR (generation_status = 'failed' AND updated_at >= $2)
               OR (generation_status = 'generated' AND generated_at >= $2)
        ),
        export_agg AS (
            SELECT
                count(*) FILTER (WHERE status IN ('Queued', 'Processing'))::int AS waiting,
                min(created_at) FILTER (WHERE status = 'Queued') AS oldest,
                count(*) FILTER (WHERE status = 'Failed' AND updated_at >= $2)::int AS failed,
                count(*) FILTER (WHERE status = 'Ready' AND updated_at >= $2)::int AS ready,
                count(*) FILTER (WHERE status = 'Processing' AND processing_started_at < $1 - interval '10 minutes')::int AS stuck
            FROM attendance_exports
            WHERE status IN ('Queued', 'Processing')
               OR (status IN ('Failed', 'Ready') AND updated_at >= $2)
        ),
        catalog_agg AS (
            SELECT
                count(*) FILTER (WHERE status IN ('Queued', 'Processing'))::int AS waiting,
                min(created_at) FILTER (WHERE status IN ('Queued', 'Processing')) AS oldest,
                count(*) FILTER (WHERE status = 'Failed' AND updated_at >= $2)::int AS failed,
                count(*) FILTER (WHERE status IN ('Review', 'Completed') AND updated_at >= $2)::int AS done
            FROM content_jobs
            WHERE status IN ('Queued', 'Processing')
               OR (status IN ('Failed', 'Review', 'Completed') AND updated_at >= $2)
        ),
        sched_agg AS (
            SELECT
                count(*)::int AS overdue,
                min(scheduled_publish_at) AS oldest
            FROM assignments
            WHERE status = 'draft' AND scheduled_publish_at < $1 - interval '5 minutes'
        ),
        file_agg AS (
            SELECT
                count(*)::int AS waiting,
                min(retry_at) FILTER (WHERE retry_at < $1 - interval '10 minutes') AS oldest_overdue,
                count(*) FILTER (WHERE retry_at < $1 - interval '10 minutes')::int AS overdue
            FROM assignment_file_deletions
        ),
        cal_agg AS (
            SELECT
                count(*) FILTER (WHERE protected_refresh_token IS NOT NULL)::int AS connected,
                count(*) FILTER (WHERE needs_reconnect)::int AS reconnect,
                count(*) FILTER (WHERE protected_refresh_token IS NOT NULL AND NOT needs_reconnect AND last_error IS NOT NULL)::int AS errored,
                count(*) FILTER (WHERE protected_refresh_token IS NOT NULL AND NOT needs_reconnect AND next_sync_at < $1 - interval '15 minutes')::int AS overdue
            FROM google_calendar_connections
        ),
        sec_agg AS (
            SELECT
                count(*) FILTER (WHERE action = 'Auth.LoginFailed' AND created_at >= $3)::int AS today_failed,
                count(*) FILTER (WHERE action = 'Auth.AccountLocked' AND created_at >= $3)::int AS today_locked,
                count(*) FILTER (WHERE action = 'Auth.RefreshTokenReuse' AND created_at >= $3)::int AS today_reuse,
                count(*) FILTER (WHERE action = 'Auth.PasswordReset' AND created_at >= $3)::int AS today_reset,
                count(*) FILTER (WHERE action = 'Auth.LoginFailed')::int AS week_failed,
                count(*) FILTER (WHERE action = 'Auth.AccountLocked')::int AS week_locked,
                count(*) FILTER (WHERE action = 'Auth.RefreshTokenReuse')::int AS week_reuse,
                count(*) FILTER (WHERE action = 'Auth.PasswordReset')::int AS week_reset
            FROM security
        ),
        user_agg AS (
            SELECT
                count(*) FILTER (WHERE lockout_end > $1)::int AS locked,
                -- Wrong passwords in a row (the login counter; reset by a good sign-in) on accounts not locked now.
                count(*) FILTER (WHERE failed_login_attempts > 0 AND (lockout_end IS NULL OR lockout_end <= $1) AND updated_at >= $2)::int AS failing_accounts,
                coalesce(sum(failed_login_attempts) FILTER (WHERE failed_login_attempts > 0 AND (lockout_end IS NULL OR lockout_end <= $1) AND updated_at >= $2), 0)::int AS failing_attempts,
                count(*) FILTER (WHERE status = 'pending')::int AS pending
            FROM users
            WHERE lockout_end > $1
               OR status = 'pending'
               OR (failed_login_attempts > 0 AND updated_at >= $2)
        ),
        import_agg AS (
            SELECT
                count(*)::int AS pending,
                min(created_at) AS oldest
            FROM import_batches
            WHERE status = 'pending'
        )
        SELECT
            email_agg.waiting,
            email_agg.oldest,
            email_agg.failed,
            email_agg.sent,
            (SELECT kind FROM email_failure ORDER BY updated_at DESC LIMIT 1),
            (SELECT max(updated_at) FROM email_failure),

            ai_agg.waiting,
            ai_agg.oldest,
            ai_agg.failed,
            ai_agg.generated,
            ai_agg.stuck,

            export_agg.waiting,
            export_agg.oldest,
            export_agg.failed,
            export_agg.ready,
            export_agg.stuck,

            catalog_agg.waiting,
            catalog_agg.oldest,
            catalog_agg.failed,
            catalog_agg.done,

            sched_agg.overdue,
            sched_agg.oldest,

            file_agg.waiting,
            file_agg.oldest_overdue,
            (SELECT count(*) FROM asset_operation_logs WHERE status = 'failed' AND updated_at >= $2)::int,
            file_agg.overdue,

            (SELECT count(*) FROM refresh_tokens WHERE session_expires_at < $1 - interval '1 day')::int,

            cal_agg.connected,
            cal_agg.reconnect,
            cal_agg.errored,
            cal_agg.overdue,

            sec_agg.today_failed,
            sec_agg.today_locked,
            sec_agg.today_reuse,
            sec_agg.today_reset,
            sec_agg.week_failed,
            sec_agg.week_locked,
            sec_agg.week_reuse,
            sec_agg.week_reset,

            user_agg.locked,
            user_agg.failing_accounts,
            user_agg.failing_attempts,
            user_agg.pending,
            import_agg.pending,
            import_agg.oldest,

            (SELECT coalesce(json_object_agg(role, people), '{}')::text FROM (
                SELECT u.role, count(DISTINCT r.user_id)::int AS people
                FROM refresh_tokens r
                JOIN users u ON u.user_id = r.user_id
                WHERE NOT r.is_revoked AND r.expires_at > $1 AND r.session_expires_at > $1
                GROUP BY u.role) active),

            (SELECT coalesce(json_agg(json_build_object('day', day, 'ok', ok, 'failed', failed) ORDER BY day), '[]')::text FROM (
                SELECT (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day,
                       count(*) FILTER (WHERE action = 'Auth.LoginSucceeded')::int AS ok,
                       count(*) FILTER (WHERE action = 'Auth.LoginFailed')::int AS failed
                FROM security
                GROUP BY 1) days),

            (SELECT coalesce(json_agg(json_build_object('source', source, 'at', at, 'kind', kind) ORDER BY at DESC), '[]')::text FROM (
                SELECT source, at, kind FROM (
                    (SELECT 'email' AS source, updated_at AS at, kind FROM email_failure)
                    UNION ALL
                    (SELECT 'aiFeedback', updated_at, 'GenerationFailed' FROM submission_ai_feedbacks
                      WHERE generation_status = 'failed' ORDER BY updated_at DESC LIMIT 8)
                    UNION ALL
                    (SELECT 'attendanceExport', updated_at, left(coalesce(failure_code, 'Unknown'), 40) FROM attendance_exports
                      WHERE status = 'Failed' ORDER BY updated_at DESC LIMIT 8)
                    UNION ALL
                    (SELECT 'catalogImport', updated_at, left(coalesce(error_code, 'Unknown'), 40) FROM content_jobs
                      WHERE status = 'Failed' ORDER BY updated_at DESC LIMIT 8)
                    UNION ALL
                    (SELECT 'googleCalendar', updated_at, left(last_error, 40) FROM google_calendar_connections
                      WHERE last_error IS NOT NULL ORDER BY updated_at DESC LIMIT 8)
                ) failures
                WHERE at >= $1 - interval '7 days'
                ORDER BY at DESC
                LIMIT 8) recent),

            pg_database_size(current_database()),
            (SELECT count(*) FROM pg_stat_activity WHERE backend_type = 'client backend')::int,
            (current_setting('max_connections')::int - current_setting('superuser_reserved_connections')::int)
        FROM email_agg, ai_agg, export_agg, catalog_agg, sched_agg, file_agg, cal_agg, sec_agg, user_agg, import_agg
        """;

    public async Task<SystemMonitoringSnapshot> ReadSystemMonitoringAsync(
        DateTimeOffset now, DateTimeOffset todayStart, DateTimeOffset weekStart, CancellationToken cancellationToken = default)
    {
        var connection = (NpgsqlConnection)Database.GetDbConnection();
        var opened = connection.State != ConnectionState.Open;
        if (opened) await Database.OpenConnectionAsync(cancellationToken);
        try
        {
            await using var command = new NpgsqlCommand(SystemMonitoringSql, connection)
            {
                // A stuck count must not hold a pooled connection: give up and let the page report the database as slow.
                CommandTimeout = 5,
            };
            foreach (var value in new[] { now, now.AddHours(-24), todayStart, weekStart })
                command.Parameters.Add(new NpgsqlParameter { Value = value.ToUniversalTime() });
            await using var reader = await command.ExecuteReaderAsync(CommandBehavior.SingleRow, cancellationToken);
            if (!await reader.ReadAsync(cancellationToken))
                throw new InvalidOperationException("The monitoring query returned no row.");
            return ReadSnapshot(reader);
        }
        finally
        {
            if (opened) await Database.CloseConnectionAsync();
        }
    }

    private static SystemMonitoringSnapshot ReadSnapshot(DbDataReader reader)
    {
        var column = 0;
        int Int() => reader.GetInt32(column++);
        DateTimeOffset? Time()
        {
            var index = column++;
            return reader.IsDBNull(index)
                ? null
                : new DateTimeOffset(DateTime.SpecifyKind(reader.GetDateTime(index), DateTimeKind.Utc));
        }
        string? Text()
        {
            var index = column++;
            return reader.IsDBNull(index) ? null : reader.GetString(index);
        }

        var emailWaiting = Int();
        var emailOldest = Time();
        var emailFailed = Int();
        var emailSent = Int();
        var emailLastKind = Text();
        var emailLastAt = Time();
        var email = new MonitoringQueueCounts(emailWaiting, emailOldest, emailFailed, emailSent, 0);
        var ai = new MonitoringQueueCounts(Int(), Time(), Int(), Int(), Int());
        var export = new MonitoringQueueCounts(Int(), Time(), Int(), Int(), Int());
        var catalog = new MonitoringQueueCounts(Int(), Time(), Int(), Int(), 0);
        var scheduledOverdue = Int();
        var scheduled = new MonitoringQueueCounts(scheduledOverdue, Time(), 0, 0, scheduledOverdue);
        var fileWaiting = Int();
        var fileOldestOverdue = Time();
        var fileFailed = Int();
        var fileOverdue = Int();
        var files = new MonitoringQueueCounts(fileWaiting, fileOldestOverdue, fileFailed, 0, fileOverdue);
        var sessionBacklog = Int();
        var calendarConnections = Int();
        var calendarReconnect = Int();
        var calendarErrored = Int();
        var calendarOverdue = Int();
        var today = new MonitoringSecurityCounts(Int(), Int(), Int(), Int());
        var week = new MonitoringSecurityCounts(Int(), Int(), Int(), Int());
        var locked = Int();
        var failingAccounts = Int();
        var failingAttempts = Int();
        var pendingAccounts = Int();
        var pendingImports = Int();
        var oldestImport = Time();
        var activeByRole = ParseActiveUsers(Text());
        var signIns = ParseSignIns(Text());
        var failures = ParseFailures(Text());
        var databaseSize = reader.GetInt64(column++);
        var connections = Int();
        var connectionLimit = Int();

        return new SystemMonitoringSnapshot(
            email, emailLastKind, emailLastAt, ai, export, catalog, scheduled, files, sessionBacklog,
            calendarConnections, calendarReconnect, calendarErrored, calendarOverdue,
            today, week, locked, failingAccounts, failingAttempts, pendingAccounts, pendingImports, oldestImport,
            activeByRole, signIns, failures, databaseSize, connections, connectionLimit);
    }

    private static IReadOnlyDictionary<string, int> ParseActiveUsers(string? json)
    {
        var result = new Dictionary<string, int>(StringComparer.Ordinal);
        if (string.IsNullOrEmpty(json)) return result;
        using var document = JsonDocument.Parse(json);
        foreach (var property in document.RootElement.EnumerateObject())
            result[property.Name] = property.Value.GetInt32();
        return result;
    }

    private static IReadOnlyList<MonitoringDayCount> ParseSignIns(string? json)
    {
        if (string.IsNullOrEmpty(json)) return [];
        using var document = JsonDocument.Parse(json);
        return document.RootElement.EnumerateArray()
            .Select(day => new MonitoringDayCount(
                DateOnly.Parse(day.GetProperty("day").GetString()!, System.Globalization.CultureInfo.InvariantCulture),
                day.GetProperty("ok").GetInt32(),
                day.GetProperty("failed").GetInt32()))
            .ToList();
    }

    private static IReadOnlyList<MonitoringFailure> ParseFailures(string? json)
    {
        if (string.IsNullOrEmpty(json)) return [];
        using var document = JsonDocument.Parse(json);
        return document.RootElement.EnumerateArray()
            .Select(failure => new MonitoringFailure(
                failure.GetProperty("source").GetString()!,
                failure.GetProperty("at").GetDateTimeOffset(),
                failure.GetProperty("kind").GetString() ?? "Unknown"))
            .ToList();
    }
}
