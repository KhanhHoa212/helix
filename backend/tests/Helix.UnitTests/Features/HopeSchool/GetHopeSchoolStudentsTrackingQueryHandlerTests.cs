using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentsTracking;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.HopeSchool;

using Program = Helix.Domain.Entities.Program;

public class GetHopeSchoolStudentsTrackingQueryHandlerTests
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
        var handler = new GetHopeSchoolStudentsTrackingQueryHandler(_contextMock.Object, _currentUserMock.Object);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            handler.Handle(new GetHopeSchoolStudentsTrackingQuery(null, null, null, null, 1, 20), CancellationToken.None));
    }

    /// <summary>
    /// Enrollments plus their classes: placements only list classes Hope School may open,
    /// which needs the class → enrollments navigation that EF fills and mocks do not.
    /// </summary>
    private void SetupEnrollments(List<Enrollment> enrollments)
    {
        _contextMock.Setup(c => c.Enrollments).Returns(enrollments.BuildMockDbSet().Object);
        var classes = enrollments.Select(e => e.Class).Where(c => c is not null).Distinct().ToList();
        foreach (var cls in classes) cls.Enrollments = enrollments.Where(e => e.ClassId == cls.Id).ToList();
        _contextMock.Setup(c => c.Classes).Returns(classes.BuildMockDbSet().Object);
    }

    [Fact]
    public async Task Handle_Representative_ReturnsStudentsFromAllRepresentativeBatchesWithPlacementDetails()
    {
        // Arrange — shared dataset: students imported by any representative are visible.
        const long repId = 10;
        var repUser = new User { Id = repId, FullName = "Rep User", Email = "rep@test.com", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active };
        var student1 = new User { Id = 101, FullName = "Alice Smith", Email = "alice@example.com", Phone = "0123456789", Role = UserRole.Student, Status = UserStatus.Active };
        var student2 = new User { Id = 102, FullName = "Bob Jones", Email = "bob@example.com", Phone = null, Role = UserRole.Student, Status = UserStatus.Inactive };
        var student3 = new User { Id = 103, FullName = "Charlie Brown", Email = "charlie@example.com", Role = UserRole.Student, Status = UserStatus.Active };

        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(repId.ToString());

        var allUsers = new List<User> { repUser, student1, student2, student3 };
        _contextMock.Setup(c => c.Users).Returns(allUsers.BuildMockDbSet().Object);

        var batch1 = new ImportBatch { Id = 1, SubmittedById = repId, Status = ImportBatchStatus.Approved, CreatedAt = DateTimeOffset.UtcNow };
        var batchOther = new ImportBatch { Id = 2, SubmittedById = 99, Status = ImportBatchStatus.Approved, CreatedAt = DateTimeOffset.UtcNow };

        var rows = new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatchId = 1, ImportBatch = batch1, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted },
            new() { Id = 2, ImportBatchId = 1, ImportBatch = batch1, CreatedUserId = 102, ReviewStatus = ImportRowReviewStatus.Accepted },
            new() { Id = 3, ImportBatchId = 2, ImportBatch = batchOther, CreatedUserId = 103, ReviewStatus = ImportRowReviewStatus.Accepted },
        };
        _contextMock.Setup(c => c.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);

        var program = new Program { Id = 5, Name = "English Foundation", Status = ProgramStatus.Active };
        var course = new Course { Id = 15, Name = "Basic English", ProgramId = 5, Program = program };
        var cls = new Class { Id = 25, Name = "ENG-01", CourseId = 15, Course = course };

        var enrollments = new List<Enrollment>
        {
            new()
            {
                Id = 1,
                StudentId = 101,
                ClassId = 25,
                Class = cls,
                Status = EnrollmentStatus.Active,
                EnrolledAt = DateTimeOffset.UtcNow
            }
        };
        SetupEnrollments(enrollments);

        var handler = new GetHopeSchoolStudentsTrackingQueryHandler(_contextMock.Object, _currentUserMock.Object);

        // Act
        var result = await handler.Handle(
            new GetHopeSchoolStudentsTrackingQuery(null, null, null, null, 1, 20),
            CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(3, result.TotalCount); // Alice & Bob plus Charlie from the other rep's batch
        Assert.Equal(3, result.Items.Count);

        var alice = result.Items.First(s => s.StudentId == 101);
        Assert.Equal("Alice Smith", alice.FullName);
        Assert.Equal("alice@example.com", alice.Email);
        Assert.Equal("0123456789", alice.Phone);
        Assert.Single(alice.Placements);
        Assert.Equal(25, alice.Placements[0].ClassId);
        Assert.Equal("ENG-01", alice.Placements[0].ClassName);
        Assert.Equal(15, alice.Placements[0].CourseId);
        Assert.Equal("Basic English", alice.Placements[0].CourseName);
        Assert.Equal(5, alice.Placements[0].ProgramId);
        Assert.Equal("English Foundation", alice.Placements[0].ProgramName);

        var bob = result.Items.First(s => s.StudentId == 102);
        Assert.Equal("Bob Jones", bob.FullName);
        Assert.Empty(bob.Placements);

        var charlie = result.Items.First(s => s.StudentId == 103);
        Assert.Equal("Charlie Brown", charlie.FullName);
        Assert.Empty(charlie.Placements);
    }

    [Fact]
    public async Task Handle_FilterByPlacementStatus_ReturnsFilteredResults()
    {
        // Arrange
        const long repId = 10;
        var repUser = new User { Id = repId, FullName = "Rep User", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active };
        var student1 = new User { Id = 101, FullName = "Alice Smith", Email = "alice@example.com", Role = UserRole.Student, Status = UserStatus.Active };
        var student2 = new User { Id = 102, FullName = "Bob Jones", Email = "bob@example.com", Role = UserRole.Student, Status = UserStatus.Inactive };

        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(repId.ToString());

        var allUsers = new List<User> { repUser, student1, student2 };
        _contextMock.Setup(c => c.Users).Returns(allUsers.BuildMockDbSet().Object);

        var batch1 = new ImportBatch { Id = 1, SubmittedById = repId, Status = ImportBatchStatus.Approved, CreatedAt = DateTimeOffset.UtcNow };
        var rows = new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatchId = 1, ImportBatch = batch1, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted },
            new() { Id = 2, ImportBatchId = 1, ImportBatch = batch1, CreatedUserId = 102, ReviewStatus = ImportRowReviewStatus.Accepted },
        };
        _contextMock.Setup(c => c.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);

        var program = new Program { Id = 5, Name = "English Foundation", Status = ProgramStatus.Active };
        var course = new Course { Id = 15, Name = "Basic English", ProgramId = 5, Program = program };
        var cls = new Class { Id = 25, Name = "ENG-01", CourseId = 15, Course = course };

        var enrollments = new List<Enrollment>
        {
            new() { Id = 1, StudentId = 101, ClassId = 25, Class = cls, Status = EnrollmentStatus.Active }
        };
        SetupEnrollments(enrollments);

        var handler = new GetHopeSchoolStudentsTrackingQueryHandler(_contextMock.Object, _currentUserMock.Object);

        // Act - filter for Placed (case-insensitive "placed")
        var placedResult = await handler.Handle(
            new GetHopeSchoolStudentsTrackingQuery(null, "placed", null, null, 1, 20),
            CancellationToken.None);

        // Act - filter for Unassigned (case-insensitive "UNASSIGNED")
        var unassignedResult = await handler.Handle(
            new GetHopeSchoolStudentsTrackingQuery(null, "UNASSIGNED", null, null, 1, 20),
            CancellationToken.None);

        // Assert
        Assert.Equal(1, placedResult.TotalCount);
        Assert.Equal(101, placedResult.Items[0].StudentId);

        Assert.Equal(1, unassignedResult.TotalCount);
        Assert.Equal(102, unassignedResult.Items[0].StudentId);
    }

    [Fact]
    public async Task Handle_FilterByCourseId_ReturnsStudentsEnrolledInThatCourse()
    {
        // Arrange
        const long repId = 10;
        var repUser = new User { Id = repId, FullName = "Rep User", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active };
        var student1 = new User { Id = 101, FullName = "Alice Smith", Email = "alice@example.com", Role = UserRole.Student, Status = UserStatus.Active };
        var student2 = new User { Id = 102, FullName = "Bob Jones", Email = "bob@example.com", Role = UserRole.Student, Status = UserStatus.Active };

        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(repId.ToString());

        var allUsers = new List<User> { repUser, student1, student2 };
        _contextMock.Setup(c => c.Users).Returns(allUsers.BuildMockDbSet().Object);

        var batch1 = new ImportBatch { Id = 1, SubmittedById = repId, Status = ImportBatchStatus.Approved, CreatedAt = DateTimeOffset.UtcNow };
        var rows = new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatchId = 1, ImportBatch = batch1, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted },
            new() { Id = 2, ImportBatchId = 1, ImportBatch = batch1, CreatedUserId = 102, ReviewStatus = ImportRowReviewStatus.Accepted },
        };
        _contextMock.Setup(c => c.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);

        var program = new Program { Id = 5, Name = "English Foundation", Status = ProgramStatus.Active };
        var courseA = new Course { Id = 15, Name = "Basic English A", ProgramId = 5, Program = program };
        var courseB = new Course { Id = 16, Name = "Basic English B", ProgramId = 5, Program = program };
        var clsA = new Class { Id = 25, Name = "ENG-01", CourseId = 15, Course = courseA };
        var clsB = new Class { Id = 26, Name = "ENG-02", CourseId = 16, Course = courseB };

        var enrollments = new List<Enrollment>
        {
            new() { Id = 1, StudentId = 101, ClassId = 25, Class = clsA, Status = EnrollmentStatus.Active },
            new() { Id = 2, StudentId = 102, ClassId = 26, Class = clsB, Status = EnrollmentStatus.Active }
        };
        SetupEnrollments(enrollments);

        var handler = new GetHopeSchoolStudentsTrackingQueryHandler(_contextMock.Object, _currentUserMock.Object);

        // Act - filter by courseId = 15
        var result = await handler.Handle(
            new GetHopeSchoolStudentsTrackingQuery(null, null, null, 15, 1, 20),
            CancellationToken.None);

        // Assert
        Assert.Equal(1, result.TotalCount);
        Assert.Equal(101, result.Items[0].StudentId);
        Assert.Equal(15, result.Items[0].Placements[0].CourseId);
    }

    [Fact]
    public async Task Handle_MultipleActiveEnrollments_ReturnsAllPlacementsOrderedByEnrolledAtDesc()
    {
        // Arrange
        const long repId = 10;
        var repUser = new User { Id = repId, FullName = "Rep User", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active };
        var student1 = new User { Id = 101, FullName = "Multi Enrolled Student", Email = "multi@example.com", Role = UserRole.Student, Status = UserStatus.Active };

        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(repId.ToString());

        var allUsers = new List<User> { repUser, student1 };
        _contextMock.Setup(c => c.Users).Returns(allUsers.BuildMockDbSet().Object);

        var batch1 = new ImportBatch { Id = 1, SubmittedById = repId, Status = ImportBatchStatus.Approved, CreatedAt = DateTimeOffset.UtcNow };
        var rows = new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatchId = 1, ImportBatch = batch1, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted }
        };
        _contextMock.Setup(c => c.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);

        var program1 = new Program { Id = 5, Name = "English Foundation", Status = ProgramStatus.Active };
        var program2 = new Program { Id = 6, Name = "Communication Skills", Status = ProgramStatus.Active };
        var course1 = new Course { Id = 15, Name = "Basic English", ProgramId = 5, Program = program1 };
        var course2 = new Course { Id = 16, Name = "Speaking Club", ProgramId = 6, Program = program2 };
        var cls1 = new Class { Id = 25, Name = "ENG-01", CourseId = 15, Course = course1 };
        var cls2 = new Class { Id = 26, Name = "SPK-01", CourseId = 16, Course = course2 };

        var earlier = DateTimeOffset.UtcNow.AddDays(-10);
        var later = DateTimeOffset.UtcNow.AddDays(-2);

        var enrollments = new List<Enrollment>
        {
            new() { Id = 1, StudentId = 101, ClassId = 25, Class = cls1, Status = EnrollmentStatus.Active, EnrolledAt = earlier },
            new() { Id = 2, StudentId = 101, ClassId = 26, Class = cls2, Status = EnrollmentStatus.Active, EnrolledAt = later }
        };
        SetupEnrollments(enrollments);

        var handler = new GetHopeSchoolStudentsTrackingQueryHandler(_contextMock.Object, _currentUserMock.Object);

        // Act
        var result = await handler.Handle(
            new GetHopeSchoolStudentsTrackingQuery(null, null, null, null, 1, 20),
            CancellationToken.None);

        // Assert
        Assert.Equal(1, result.TotalCount);
        var student = result.Items[0];
        Assert.Equal(2, student.Placements.Count);
        // Ordered by EnrolledAt desc: SPK-01 should be first
        Assert.Equal(26, student.Placements[0].ClassId);
        Assert.Equal("SPK-01", student.Placements[0].ClassName);
        Assert.Equal(25, student.Placements[1].ClassId);
        Assert.Equal("ENG-01", student.Placements[1].ClassName);
    }
}
