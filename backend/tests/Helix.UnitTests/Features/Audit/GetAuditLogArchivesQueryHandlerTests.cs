using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Audit.Queries.GetAuditLogArchives;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Audit;

public class GetAuditLogArchivesQueryHandlerTests
{
    private static AuditLogArchive Archive(long id, string period, DateTimeOffset start) => new()
    {
        Id = id,
        Period = period,
        PeriodStart = start,
        PeriodEnd = start.AddMonths(1),
        StorageKey = "uploads/audit-archives/secret.zip",
        Status = AuditLogArchiveStatus.Completed,
        RowCount = 10,
        ByteSize = 100,
    };

    [Fact]
    public async Task Handle_ArchivesOnTwoPages_ReturnsNewestFirstWithTotal()
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.AuditLogArchives).Returns(new List<AuditLogArchive>
        {
            Archive(1, "2026-07", new(2026, 6, 30, 17, 0, 0, TimeSpan.Zero)),
            Archive(3, "2026-09", new(2026, 8, 31, 17, 0, 0, TimeSpan.Zero)),
            Archive(2, "2026-08", new(2026, 7, 31, 17, 0, 0, TimeSpan.Zero)),
        }.BuildMockDbSet().Object);
        var handler = new GetAuditLogArchivesQueryHandler(context.Object);

        var first = await handler.Handle(new GetAuditLogArchivesQuery(1, 2), CancellationToken.None);
        var second = await handler.Handle(new GetAuditLogArchivesQuery(2, 2), CancellationToken.None);

        Assert.Equal(3, first.TotalCount);
        Assert.Equal(["2026-09", "2026-08"], first.Items.Select(i => i.Period));
        Assert.Equal(["2026-07"], second.Items.Select(i => i.Period));
        Assert.DoesNotContain(typeof(Helix.Application.Features.Audit.DTOs.AuditLogArchiveDto).GetProperties(),
            p => p.Name == "StorageKey");
    }
}
