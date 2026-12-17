using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Audit.Queries.ExportAuditLogs;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Audit.Archive;

internal sealed record AuditArchiveFileResult(int RowCount, long? LastAuditLogId);

/// <summary>
/// Writes one month of <c>audit_logs</c> as a zip holding a single UTF-8 (BOM) CSV entry.
/// Rows are read by id keyset in chunks so memory stays bounded.
/// </summary>
internal static class AuditArchiveFileWriter
{
    public const int ChunkSize = 2000;

    private const string Header =
        "audit_log_id,created_at_utc,actor_user_id,actor_name,actor_email,action,action_label,entity_type,entity_id,target_name,target_email,details,ip_address,user_agent";

    private const string UserEntityType = "User";

    public static async Task<AuditArchiveFileResult> WriteAsync(
        IApplicationDbContext context,
        DateTimeOffset periodStart,
        DateTimeOffset periodEnd,
        string entryName,
        Stream output,
        CancellationToken cancellationToken)
    {
        var rowCount = 0;
        long? lastId = null;

        using (var archive = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true))
        {
            var entry = archive.CreateEntry(entryName, CompressionLevel.Optimal);
            await using var entryStream = entry.Open();
            await using var writer = new StreamWriter(
                entryStream, new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));

            await writer.WriteAsync(Header + "\r\n");

            var cursor = 0L;
            while (true)
            {
                cancellationToken.ThrowIfCancellationRequested();

                var chunk = await context.AuditLogs
                    .AsNoTracking()
                    .Where(l => l.CreatedAt >= periodStart && l.CreatedAt < periodEnd && l.Id > cursor)
                    .OrderBy(l => l.Id)
                    .Take(ChunkSize)
                    .ToListAsync(cancellationToken);

                if (chunk.Count == 0)
                {
                    break;
                }

                var userIds = new HashSet<long>();
                foreach (var log in chunk)
                {
                    if (log.ActorUserId is { } actorId)
                    {
                        userIds.Add(actorId);
                    }

                    if (log.EntityType == UserEntityType && long.TryParse(
                            log.EntityId, NumberStyles.None, CultureInfo.InvariantCulture, out var targetId))
                    {
                        userIds.Add(targetId);
                    }
                }

                var ids = userIds.ToList();
                var users = ids.Count == 0
                    ? new Dictionary<long, (string? FullName, string? Email)>()
                    : (await context.Users
                        .AsNoTracking()
                        .Where(u => ids.Contains(u.Id))
                        .Select(u => new { u.Id, u.FullName, u.Email })
                        .ToListAsync(cancellationToken))
                        .ToDictionary(u => u.Id, u => ((string?)u.FullName, (string?)u.Email));

                foreach (var log in chunk)
                {
                    string? actorName = null, actorEmail = null, targetName = null, targetEmail = null;
                    if (log.ActorUserId is { } aid && users.TryGetValue(aid, out var actor))
                    {
                        (actorName, actorEmail) = actor;
                    }

                    if (log.EntityType == UserEntityType && long.TryParse(
                            log.EntityId, NumberStyles.None, CultureInfo.InvariantCulture, out var tid)
                        && users.TryGetValue(tid, out var target))
                    {
                        (targetName, targetEmail) = target;
                    }

                    var line = string.Join(",",
                        AuditLogCsvBuilder.EscapeCsv(log.Id.ToString(CultureInfo.InvariantCulture)),
                        AuditLogCsvBuilder.EscapeCsv(log.CreatedAt.UtcDateTime
                            .ToString("yyyy-MM-ddTHH:mm:ss.fffffffZ", CultureInfo.InvariantCulture)),
                        AuditLogCsvBuilder.EscapeCsv(log.ActorUserId?.ToString(CultureInfo.InvariantCulture)),
                        AuditLogCsvBuilder.EscapeCsv(actorName),
                        AuditLogCsvBuilder.EscapeCsv(actorEmail),
                        AuditLogCsvBuilder.EscapeCsv(log.Action),
                        AuditLogCsvBuilder.EscapeCsv(AuditActionLabels.Resolve(log.Action)),
                        AuditLogCsvBuilder.EscapeCsv(log.EntityType),
                        AuditLogCsvBuilder.EscapeCsv(log.EntityId),
                        AuditLogCsvBuilder.EscapeCsv(targetName),
                        AuditLogCsvBuilder.EscapeCsv(targetEmail),
                        AuditLogCsvBuilder.EscapeCsv(log.Details),
                        AuditLogCsvBuilder.EscapeCsv(log.IpAddress),
                        AuditLogCsvBuilder.EscapeCsv(log.UserAgent));

                    await writer.WriteAsync(line + "\r\n");
                }

                rowCount += chunk.Count;
                cursor = chunk[^1].Id;
                lastId = cursor;

                if (chunk.Count < ChunkSize)
                {
                    break;
                }
            }

            await writer.FlushAsync(cancellationToken);
        }

        return new AuditArchiveFileResult(rowCount, lastId);
    }

    /// <summary>Hashes from the stream's current position; the caller positions the stream.</summary>
    public static string ComputeSha256Hex(Stream stream) =>
        Convert.ToHexStringLower(SHA256.HashData(stream));
}
