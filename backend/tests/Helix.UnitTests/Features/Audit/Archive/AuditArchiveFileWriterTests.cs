using System.IO.Compression;
using System.Text;
using Helix.Application.Features.Audit.Archive;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;

namespace Helix.UnitTests.Features.Audit.Archive;

public class AuditArchiveFileWriterTests
{
    private const string ExpectedHeader =
        "audit_log_id,created_at_utc,actor_user_id,actor_name,actor_email,action,action_label,entity_type,entity_id,target_name,target_email,details,ip_address,user_agent";

    private static readonly DateTimeOffset Start = new(2026, 7, 31, 17, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset End = new(2026, 8, 31, 17, 0, 0, TimeSpan.Zero);
    private const string Entry = "helix-audit-2026-08.csv";

    private static AuditLog Log(long id, DateTimeOffset at, long? actor = null, string action = "User.Created",
        string? entityType = null, string? entityId = null, string? details = null, string? ua = null) =>
        new()
        {
            Id = id, CreatedAt = at, ActorUserId = actor, Action = action,
            EntityType = entityType, EntityId = entityId, Details = details, UserAgent = ua
        };

    private static async Task<(byte[] Raw, string[] Lines, int Rows, long? LastId)> RunAsync(
        List<AuditLog> logs, List<User>? users = null)
    {
        var context = MockDbSetFactory.CreateContext();
        context.SetupGet(c => c.AuditLogs).Returns(MockDbSetFactory.Create(logs).Object);
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(users ?? []).Object);

        using var output = new MemoryStream();
        var result = await AuditArchiveFileWriter.WriteAsync(
            context.Object, Start, End, Entry, output, CancellationToken.None);

        Assert.True(output.CanRead);
        output.Position = 0;
        using var zip = new ZipArchive(output, ZipArchiveMode.Read, leaveOpen: true);
        var entry = Assert.Single(zip.Entries);
        Assert.Equal(Entry, entry.Name);
        using var raw = new MemoryStream();
        using (var s = entry.Open()) { await s.CopyToAsync(raw); }
        var bytes = raw.ToArray();
        var text = new UTF8Encoding(true).GetString(bytes, 3, bytes.Length - 3);
        var lines = text.Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        return (bytes, lines, result.RowCount, result.LastAuditLogId);
    }

    [Fact]
    public async Task WriteAsync_RowsInMonth_WritesHeaderAndRowsOrderedById()
    {
        var logs = new List<AuditLog>
        {
            Log(5, Start.AddDays(2)), Log(2, Start.AddDays(1)), Log(9, Start.AddDays(3)),
            Log(10, End)
        };

        var (raw, lines, rows, lastId) = await RunAsync(logs);

        Assert.Equal(3, rows);
        Assert.Equal(9, lastId);
        Assert.Equal([0xEF, 0xBB, 0xBF], raw.Take(3).ToArray());
        Assert.Equal(ExpectedHeader, lines[0]);
        Assert.Equal(4, lines.Length);
        Assert.StartsWith("\"2\",", lines[1]);
        Assert.StartsWith("\"5\",", lines[2]);
        Assert.StartsWith("\"9\",", lines[3]);
        Assert.Contains("\"2026-08-01T17:00:00.0000000Z\"", lines[1], StringComparison.Ordinal);
    }

    [Fact]
    public async Task WriteAsync_ActorAndTargetMissing_WritesEmptyCells()
    {
        var logs = new List<AuditLog>
        {
            Log(1, Start.AddDays(1), actor: 77, entityType: "User", entityId: "88")
        };

        var (_, lines, rows, _) = await RunAsync(logs);

        Assert.Equal(1, rows);
        Assert.Equal(2, lines.Length);
        Assert.EndsWith(",\"\",\"\",\"\"", lines[1]);
        Assert.Contains("\"77\",\"\",\"\",", lines[1]);
    }

    [Fact]
    public async Task WriteAsync_ValuesWithQuotesNewlinesAndFormula_AreEscaped()
    {
        var logs = new List<AuditLog>
        {
            Log(1, Start.AddDays(1), details: "=HYPERLINK(\"x\")"),
            Log(2, Start.AddDays(1), details: "line1\nline2")
        };

        var (_, lines, _, _) = await RunAsync(logs);

        Assert.Contains("\"'=HYPERLINK(\"\"x\"\")\"", lines[1]);
        Assert.Contains("\"line1\nline2\"", string.Join("\r\n", lines));
    }

    [Fact]
    public async Task WriteAsync_NoRows_ReturnsZeroAndNullLastId()
    {
        var (_, lines, rows, lastId) = await RunAsync([]);

        Assert.Equal(0, rows);
        Assert.Null(lastId);
        Assert.Single(lines);
        Assert.Equal(ExpectedHeader, lines[0]);
    }

    [Fact]
    public void ComputeSha256Hex_SameBytes_SameHash()
    {
        using var a = new MemoryStream([1, 2, 3]);
        using var b = new MemoryStream([1, 2, 3]);

        var hashA = AuditArchiveFileWriter.ComputeSha256Hex(a);
        var hashB = AuditArchiveFileWriter.ComputeSha256Hex(b);

        Assert.Equal(hashA, hashB);
        Assert.Equal(64, hashA.Length);
        Assert.Equal(hashA.ToLowerInvariant(), hashA);
    }
}
