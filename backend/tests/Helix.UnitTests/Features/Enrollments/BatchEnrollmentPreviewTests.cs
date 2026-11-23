using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Enrollments.Commands.EnrollBatchStudents;
using Helix.Application.Features.Enrollments.Queries.GetBatchEnrollmentPreview;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Enrollments;

public class BatchEnrollmentPreviewTests
{
    [Fact]
    public async Task Preview_MixedCreatedAndExistingStudents_DeduplicatesAndExcludesExistingEnrollment()
    {
        var (db, current, target) = Fixture();
        var result = await new GetBatchEnrollmentPreviewQueryHandler(db.Object, current).Handle(new(1, 5), default);

        Assert.Equal(2, result.CandidateCount);
        Assert.Equal(1, result.AlreadyEnrolledCount);
        Assert.Equal(1, result.ToEnrollCount);
        Assert.True(result.CanEnroll);
        db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        Assert.Single(target.Enrollments);
    }

    [Fact]
    public async Task Enroll_WhenCapacityChangesAfterPreview_RequiresNewConfirmation()
    {
        var (db, current, target) = Fixture();
        var preview = await new GetBatchEnrollmentPreviewQueryHandler(db.Object, current).Handle(new(1, 5), default);
        target.Capacity++;

        var handler = new EnrollBatchStudentsCommandHandler(db.Object, current,
            Mock.Of<IDateTimeService>(c => c.UtcNow == new DateTime(2026, 10, 20, 0, 0, 0, DateTimeKind.Utc)), Mock.Of<IAuditScope>(), Mock.Of<IAppNotificationPublisher>());
        var error = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new(1, 5, ExpectedPreviewVersion: preview.Version), default));

        Assert.Contains("preview", error.Message, StringComparison.OrdinalIgnoreCase);
        db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private static (Mock<IApplicationDbContext> Db, ICurrentUserService Current, Class Target) Fixture()
    {
        var db = new Mock<IApplicationDbContext>();
        var current = Mock.Of<ICurrentUserService>(c => c.IsAuthenticated && c.UserId == "10");
        db.SetupGet(c => c.Users).Returns(new List<User>
        {
            new() { Id = 10, Role = UserRole.Coordinator },
            new() { Id = 101, Role = UserRole.Student, Email = "new@example.test" },
            new() { Id = 102, Role = UserRole.Student, Email = "existing@example.test" },
            new() { Id = 103, Role = UserRole.Mentor, Email = "mentor@example.test" }
        }.BuildMockDbSet().Object);
        var batch = new ImportBatch { Id = 1, Status = ImportBatchStatus.Approved,
            Rows = [new() { CreatedUserId = 101 }, new() { Email = "EXISTING@example.test" },
                new() { CreatedUserId = 101 }, new() { CreatedUserId = 103 }] };
        db.SetupGet(c => c.ImportBatches).Returns(new List<ImportBatch> { batch }.BuildMockDbSet().Object);
        var target = new Class { Id = 5, Name = "Class", Capacity = 2,
            Course = new Course { Program = new Helix.Domain.Entities.Program { Status = ProgramStatus.Active } },
            Enrollments = [new() { StudentId = 101, Status = EnrollmentStatus.Active }] };
        db.SetupGet(c => c.Classes).Returns(new List<Class> { target }.BuildMockDbSet().Object);
        db.Setup(c => c.ExecuteClassEnrollmentAsync(It.IsAny<long>(), It.IsAny<long>(), It.IsAny<long>(),
                It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, long, long, Func<CancellationToken, Task>, CancellationToken>((_, _, _, operation, token) => operation(token));
        return (db, current, target);
    }
}
