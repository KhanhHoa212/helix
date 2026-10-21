using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

internal sealed class StudentImportTestFixture
{
    public static readonly DateTimeOffset Now = new(2026, 9, 29, 8, 0, 0, TimeSpan.Zero);

    public Mock<IApplicationDbContext> Context { get; } = new();
    public Mock<ICurrentUserService> CurrentUser { get; } = new();
    public Mock<IDateTimeService> Clock { get; } = new();
    public AuditScope AuditScope { get; } = new() { Current = new AuditLog() };
    public List<User> Users { get; } = [];
    public List<ImportBatch> Batches { get; } = [];
    public List<ImportBatchRow> Rows { get; } = [];
    public List<OutboxEmailJob> OutboxJobs { get; } = [];
    public Mock<DbSet<User>> UserSet { get; }
    public Mock<DbSet<ImportBatch>> BatchSet { get; }
    public Mock<DbSet<OutboxEmailJob>> OutboxSet { get; }
    public Mock<IAppUrlService> UrlService { get; } = new();
    public Mock<IOutboxEmailProcessor> OutboxProcessor { get; } = new();
    public User Actor { get; }

    public StudentImportTestFixture(UserRole role = UserRole.HopeSchoolRepresentative)
    {
        Actor = new User
        {
            Id = 7,
            FullName = "Hope Representative",
            Email = "actor@example.com",
            Role = role,
            Status = UserStatus.Active
        };
        Users.Add(Actor);
        UserSet = MockDbSetFactory.Create(Users);
        UserSet.Setup(set => set.AddRange(It.IsAny<IEnumerable<User>>()))
            .Callback<IEnumerable<User>>(users => Users.AddRange(users));
        BatchSet = MockDbSetFactory.Create(Batches);
        BatchSet.Setup(set => set.Add(It.IsAny<ImportBatch>()))
            .Callback<ImportBatch>(batch =>
            {
                batch.SubmittedBy = Users.Single(user => user.Id == batch.SubmittedById);
                Batches.Add(batch);
                foreach (var row in batch.Rows)
                {
                    row.ImportBatch = batch;
                    Rows.Add(row);
                }
            });
        OutboxSet = MockDbSetFactory.Create(OutboxJobs);
        OutboxSet.Setup(set => set.AddRange(It.IsAny<IEnumerable<OutboxEmailJob>>()))
            .Callback<IEnumerable<OutboxEmailJob>>(jobs => OutboxJobs.AddRange(jobs));
        Context.SetupGet(context => context.Users).Returns(UserSet.Object);
        Context.SetupGet(context => context.ImportBatches).Returns(BatchSet.Object);
        Context.SetupGet(context => context.ImportBatchRows).Returns(MockDbSetFactory.Create(Rows).Object);
        Context.SetupGet(context => context.OutboxEmailJobs).Returns(OutboxSet.Object);
        UrlService.Setup(service => service.GetActivationUrl(It.IsAny<string>()))
            .Returns<string>(token => $"https://app.helix.edu.vn/auth/setup-password?token={token}");
        Context.Setup(context => context.ExecuteInTransactionAsync(
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task>, CancellationToken>((action, token) => action(token));
        Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(() =>
            {
                var nextUserId = Users.Max(user => user.Id) + 1;
                foreach (var user in Users.Where(user => user.Id == 0))
                    user.Id = nextUserId++;
                var nextBatchId = Batches.Count == 0 ? 1 : Batches.Max(batch => batch.Id) + 1;
                foreach (var batch in Batches.Where(batch => batch.Id == 0))
                    batch.Id = nextBatchId++;
                foreach (var row in Batches.SelectMany(batch => batch.Rows))
                {
                    row.ImportBatchId = row.ImportBatch.Id;
                    if (row.CreatedUser is not null)
                        row.CreatedUserId = row.CreatedUser.Id;
                }
                return 1;
            });
        CurrentUser.SetupGet(current => current.IsAuthenticated).Returns(true);
        CurrentUser.SetupGet(current => current.UserId).Returns(Actor.Id.ToString());
        Clock.SetupGet(clock => clock.UtcNow).Returns(Now.UtcDateTime);
    }

    public ImportBatch AddBatch(long id = 10, long? ownerId = null, ImportBatchStatus status = ImportBatchStatus.Pending)
    {
        var owner = ownerId is null || ownerId == Actor.Id
            ? Actor
            : new User { Id = ownerId.Value, FullName = "Other Representative", Role = UserRole.HopeSchoolRepresentative };
        var batch = new ImportBatch
        {
            Id = id,
            SubmittedById = owner.Id,
            SubmittedBy = owner,
            FileName = "students.xlsx",
            Status = status,
            TotalRecords = 1,
            CreatedAt = Now.AddDays(-1),
            UpdatedAt = Now.AddDays(-1),
            ClientRequestId = Guid.NewGuid(),
            Rows = []
        };
        var row = new ImportBatchRow
        {
            Id = id * 10,
            ImportBatchId = id,
            ImportBatch = batch,
            SourceRowNumber = 2,
            FullName = "Nguyễn Văn An",
            Email = $"student{id}@example.com",
            PendingEmail = status == ImportBatchStatus.Pending ? $"student{id}@example.com" : null,
            Phone = "0901234567"
        };
        batch.Rows.Add(row);
        Rows.Add(row);
        Batches.Add(batch);
        return batch;
    }

    public static SubmitImportBatchCommand ValidSubmit() => new(
        Guid.NewGuid(),
        "students.xlsx",
        [new SubmitImportBatchRow(2, "Nguyễn Văn An", "an@example.com", "0901234567")]);

    public void VerifyNoSave() => Context.Verify(
        context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
}
