using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolSummary;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.HopeSchool;

using Program = Helix.Domain.Entities.Program;

public class GetHopeSchoolSummaryQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();

    private void SetupActor(long actorId, UserRole role)
    {
        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(actorId.ToString());

        var actor = new User
        {
            Id = actorId,
            FullName = "Test Actor",
            Email = "actor@test.com",
            Role = role,
            Status = UserStatus.Active
        };

        var users = new List<User> { actor };
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Mentor)]
    public async Task Handle_UnauthorizedRole_ThrowsForbiddenAccessException(UserRole role)
    {
        SetupActor(1, role);
        var handler = new GetHopeSchoolSummaryQueryHandler(_contextMock.Object, _currentUserMock.Object);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            handler.Handle(new GetHopeSchoolSummaryQuery(), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_HopeSchoolRepresentative_ReturnsMetricsAcrossAllRepresentativeBatches()
    {
        // Arrange — shared dataset: the representative sees every Hope School batch,
        // including batches submitted by other representative accounts.
        const long repId = 10;
        const long otherRepId = 20;

        var repUser = new User { Id = repId, FullName = "Rep User", Email = "rep@test.com", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active };
        var student1 = new User { Id = 101, FullName = "Student One", Email = "s1@test.com", Role = UserRole.Student, Status = UserStatus.Active };
        var student2 = new User { Id = 102, FullName = "Student Two", Email = "s2@test.com", Role = UserRole.Student, Status = UserStatus.Inactive };
        var student3 = new User { Id = 103, FullName = "Other Rep Student", Email = "s3@test.com", Role = UserRole.Student, Status = UserStatus.Active };

        var allUsers = new List<User> { repUser, student1, student2, student3 };
        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(repId.ToString());
        _contextMock.Setup(c => c.Users).Returns(allUsers.BuildMockDbSet().Object);

        var batch1 = new ImportBatch { Id = 1, SubmittedById = repId, Status = ImportBatchStatus.Approved };
        var batch2 = new ImportBatch { Id = 2, SubmittedById = repId, Status = ImportBatchStatus.Pending };
        var batch3 = new ImportBatch { Id = 3, SubmittedById = otherRepId, Status = ImportBatchStatus.Approved };

        var batches = new List<ImportBatch> { batch1, batch2, batch3 };
        _contextMock.Setup(c => c.ImportBatches).Returns(batches.BuildMockDbSet().Object);

        var rows = new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatchId = 1, ImportBatch = batch1, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted },
            new() { Id = 2, ImportBatchId = 1, ImportBatch = batch1, CreatedUserId = 102, ReviewStatus = ImportRowReviewStatus.Accepted },
            new() { Id = 3, ImportBatchId = 3, ImportBatch = batch3, CreatedUserId = 103, ReviewStatus = ImportRowReviewStatus.Accepted },
            // Still waiting for the coordinator's review in the pending batch.
            new() { Id = 4, ImportBatchId = 2, ImportBatch = batch2, CreatedUserId = 104, ReviewStatus = ImportRowReviewStatus.Pending },
        };
        _contextMock.Setup(c => c.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);

        var enrollments = new List<Enrollment>
        {
            new() { Id = 1, StudentId = 101, ClassId = 1, Status = EnrollmentStatus.Active }
        };
        _contextMock.Setup(c => c.Enrollments).Returns(enrollments.BuildMockDbSet().Object);

        var program1 = new Program { Id = 1, Name = "English", Status = ProgramStatus.Active };
        var course1 = new Course { Id = 1, Name = "Basic", Program = program1 };
        var classes1 = new List<Class>
        {
            new() { Id = 1, Name = "Class 1", Course = course1 },
            new() { Id = 2, Name = "Class 2", Course = course1 }
        };
        // Classes are visible to Hope School only when they hold a Hope student (navigation needed by mocks).
        foreach (var cls in classes1) cls.Enrollments = enrollments.Where(e => e.ClassId == cls.Id).ToList();
        _contextMock.Setup(c => c.Classes).Returns(classes1.BuildMockDbSet().Object);

        var handler = new GetHopeSchoolSummaryQueryHandler(_contextMock.Object, _currentUserMock.Object);

        // Act
        var result = await handler.Handle(new GetHopeSchoolSummaryQuery(), CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(3, result.TotalStudentsImported); // students from batch1 and the other rep's batch3
        Assert.Equal(2, result.ActiveStudentsCount); // student1 and student3 are Active
        Assert.Equal(1, result.AwaitingReviewStudentsCount); // row 4 in the pending batch
        Assert.Equal(1, result.AssignedStudentsCount); // student1 is enrolled
        Assert.Equal(2, result.UnassignedStudentsCount); // student2 and student3 are unassigned
        Assert.Equal(3, result.TotalBatchesSubmitted); // batch1, batch2 and batch3
        Assert.Equal(2, result.ApprovedBatchesCount);
        Assert.Equal(1, result.PendingBatchesCount);
        Assert.Equal(0, result.RejectedBatchesCount);
        Assert.Equal(1, result.TotalClassesCount); // only class 1 holds a Hope student
    }

    [Fact]
    public async Task Handle_Coordinator_ReturnsMetricsAcrossAllBatches()
    {
        // Arrange
        const long coordId = 5;
        var coordUser = new User { Id = coordId, FullName = "Coordinator", Email = "coord@test.com", Role = UserRole.Coordinator, Status = UserStatus.Active };
        var student1 = new User { Id = 101, FullName = "Student One", Email = "s1@test.com", Role = UserRole.Student, Status = UserStatus.Active };
        var student2 = new User { Id = 102, FullName = "Student Two", Email = "s2@test.com", Role = UserRole.Student, Status = UserStatus.Inactive };
        var student3 = new User { Id = 103, FullName = "Student Three", Email = "s3@test.com", Role = UserRole.Student, Status = UserStatus.Active };

        var allUsers = new List<User> { coordUser, student1, student2, student3 };
        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(coordId.ToString());
        _contextMock.Setup(c => c.Users).Returns(allUsers.BuildMockDbSet().Object);

        var batch1 = new ImportBatch { Id = 1, SubmittedById = 10, Status = ImportBatchStatus.Approved };
        var batch2 = new ImportBatch { Id = 2, SubmittedById = 20, Status = ImportBatchStatus.Approved };
        var batch3 = new ImportBatch { Id = 3, SubmittedById = 20, Status = ImportBatchStatus.Rejected };

        var batches = new List<ImportBatch> { batch1, batch2, batch3 };
        _contextMock.Setup(c => c.ImportBatches).Returns(batches.BuildMockDbSet().Object);

        var rows = new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatchId = 1, ImportBatch = batch1, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted },
            new() { Id = 2, ImportBatchId = 2, ImportBatch = batch2, CreatedUserId = 102, ReviewStatus = ImportRowReviewStatus.Accepted },
            new() { Id = 3, ImportBatchId = 2, ImportBatch = batch2, CreatedUserId = 103, ReviewStatus = ImportRowReviewStatus.Accepted },
        };
        _contextMock.Setup(c => c.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);

        var enrollments = new List<Enrollment>
        {
            new() { Id = 1, StudentId = 101, ClassId = 1, Status = EnrollmentStatus.Active },
            new() { Id = 2, StudentId = 103, ClassId = 2, Status = EnrollmentStatus.Active }
        };
        _contextMock.Setup(c => c.Enrollments).Returns(enrollments.BuildMockDbSet().Object);

        var program2 = new Program { Id = 1, Name = "English", Status = ProgramStatus.Active };
        var course2 = new Course { Id = 1, Name = "Basic", Program = program2 };
        var classes2 = new List<Class>
        {
            new() { Id = 1, Name = "Class 1", Course = course2 },
            new() { Id = 2, Name = "Class 2", Course = course2 }
        };
        // Classes are visible to Hope School only when they hold a Hope student (navigation needed by mocks).
        foreach (var cls in classes2) cls.Enrollments = enrollments.Where(e => e.ClassId == cls.Id).ToList();
        _contextMock.Setup(c => c.Classes).Returns(classes2.BuildMockDbSet().Object);

        var handler = new GetHopeSchoolSummaryQueryHandler(_contextMock.Object, _currentUserMock.Object);

        // Act
        var result = await handler.Handle(new GetHopeSchoolSummaryQuery(), CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(3, result.TotalStudentsImported); // all 3 students
        Assert.Equal(2, result.ActiveStudentsCount);
        Assert.Equal(0, result.AwaitingReviewStudentsCount);
        Assert.Equal(2, result.AssignedStudentsCount);
        Assert.Equal(1, result.UnassignedStudentsCount);
        Assert.Equal(3, result.TotalBatchesSubmitted);
        Assert.Equal(2, result.ApprovedBatchesCount);
        Assert.Equal(0, result.PendingBatchesCount);
        Assert.Equal(1, result.RejectedBatchesCount);
        Assert.Equal(2, result.TotalClassesCount); // classes 1 and 2 each hold a Hope student
    }
}
