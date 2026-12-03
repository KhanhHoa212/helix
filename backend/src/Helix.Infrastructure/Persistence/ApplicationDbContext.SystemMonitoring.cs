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
        )
        SELECT
            (SELECT count(*) FROM outbox_email_jobs WHERE status IN ('pending', 'processing'))::int,
            (SELECT min(created_at) FROM outbox_email_jobs WHERE status IN ('pending', 'processing')),
            (SELECT count(*) FROM outbox_email_jobs WHERE status = 'failed' AND updated_at >= $2)::int,
            (SELECT count(*) FROM outbox_email_jobs WHERE status = 'sent' AND sent_at >= $2)::int,
            (SELECT kind FROM email_failure ORDER BY updated_at DESC LIMIT 1),
            (SELECT max(updated_at) FROM email_failure),

            (SELECT count(*) FROM submission_ai_feedbacks WHERE generation_status IN ('pending', 'processing'))::int,
            (SELECT min(created_at) FROM submission_ai_feedbacks WHERE generation_status IN ('pending', 'processing')),
            (SELECT count(*) FROM submission_ai_feedbacks WHERE generation_status = 'failed' AND updated_at >= $2)::int,
            (SELECT count(*) FROM submission_ai_feedbacks WHERE generation_status = 'generated' AND generated_at >= $2)::int,
            (SELECT count(*) FROM submission_ai_feedbacks
              WHERE generation_status = 'processing' AND claimed_at < $1 - interval '15 minutes')::int,

            (SELECT count(*) FROM attendance_exports WHERE status IN ('Queued', 'Processing'))::int,
            (SELECT min(created_at) FROM attendance_exports WHERE status = 'Queued'),
            (SELECT count(*) FROM attendance_exports WHERE status = 'Failed' AND updated_at >= $2)::int,
            (SELECT count(*) FROM attendance_exports WHERE status = 'Ready' AND updated_at >= $2)::int,
            (SELECT count(*) FROM attendance_exports
              WHERE status = 'Processing' AND processing_started_at < $1 - interval '10 minutes')::int,

            (SELECT count(*) FROM content_jobs WHERE status IN ('Queued', 'Processing'))::int,
            (SELECT min(created_at) FROM content_jobs WHERE status IN ('Queued', 'Processing')),
            (SELECT count(*) FROM content_jobs WHERE status = 'Failed' AND updated_at >= $2)::int,
            (SELECT count(*) FROM content_jobs WHERE status IN ('Review', 'Completed') AND updated_at >= $2)::int,

            (SELECT count(*) FROM assignments
              WHERE status = 'draft' AND scheduled_publish_at < $1 - interval '5 minutes')::int,
            (SELECT min(scheduled_publish_at) FROM assignments
              WHERE status = 'draft' AND scheduled_publish_at < $1 - interval '5 minutes'),

            (SELECT count(*) FROM assignment_file_deletions)::int,
            (SELECT min(retry_at) FROM assignment_file_deletions WHERE retry_at < $1 - interval '10 minutes'),
            (SELECT count(*) FROM asset_operation_logs WHERE status = 'failed' AND updated_at >= $2)::int,
            (SELECT count(*) FROM assignment_file_deletions WHERE retry_at < $1 - interval '10 minutes')::int,

            (SELECT count(*) FROM refresh_tokens WHERE session_expires_at < $1 - interval '1 day')::int,

            (SELECT count(*) FROM google_calendar_connections WHERE protected_refresh_token IS NOT NULL)::int,
            (SELECT count(*) FROM google_calendar_connections WHERE needs_reconnect)::int,
            (SELECT count(*) FROM google_calendar_connections
              WHERE protected_refresh_token IS NOT NULL AND NOT needs_reconnect AND last_error IS NOT NULL)::int,
            (SELECT count(*) FROM google_calendar_connections
              WHERE protected_refresh_token IS NOT NULL AND NOT needs_reconnect
                AND next_sync_at < $1 - interval '15 minutes')::int,

            (SELECT count(*) FROM security WHERE action = 'Auth.LoginFailed' AND created_at >= $3)::int,
            (SELECT count(*) FROM security WHERE action = 'Auth.AccountLocked' AND created_at >= $3)::int,
            (SELECT count(*) FROM security WHERE action = 'Auth.RefreshTokenReuse' AND created_at >= $3)::int,
            (SELECT count(*) FROM security WHERE action = 'Auth.PasswordReset' AND created_at >= $3)::int,
            (SELECT count(*) FROM security WHERE action = 'Auth.LoginFailed')::int,
            (SELECT count(*) FROM security WHERE action = 'Auth.AccountLocked')::int,
            (SELECT count(*) FROM security WHERE action = 'Auth.RefreshTokenReuse')::int,
            (SELECT count(*) FROM security WHERE action = 'Auth.PasswordReset')::int,

            (SELECT count(*) FROM users WHERE lockout_end > $1)::int,
            -- Wrong passwords in a row (the login counter; reset by a good sign-in) on accounts not locked now.
            (SELECT count(*) FROM users WHERE failed_login_attempts > 0 AND (lockout_end IS NULL OR lockout_end <= $1) AND updated_at >= $2)::int,
            (SELECT coalesce(sum(failed_login_attempts), 0) FROM users WHERE failed_login_attempts > 0 AND (lockout_end IS NULL OR lockout_end <= $1) AND updated_at >= $2)::int,
            (SELECT count(*) FROM users WHERE status = 'pending')::int,
            (SELECT count(*) FROM import_batches WHERE status = 'pending')::int,
            (SELECT min(created_at) FROM import_batches WHERE status = 'pending'),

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
