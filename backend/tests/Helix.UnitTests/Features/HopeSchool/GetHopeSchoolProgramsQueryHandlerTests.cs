using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolPrograms;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.HopeSchool;

using Program = Helix.Domain.Entities.Program;

public class GetHopeSchoolProgramsQueryHandlerTests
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
        var handler = new GetHopeSchoolProgramsQueryHandler(_contextMock.Object, _currentUserMock.Object);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            handler.Handle(new GetHopeSchoolProgramsQuery(), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_ReturnsPagedActiveProgramsWithCourseAndEnrollmentCounts()
    {
        // Arrange
        const long repId = 10;
        var repUser = new User { Id = repId, FullName = "Rep User", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active };
        var student1 = new User { Id = 101, FullName = "Alice", Role = UserRole.Student, Status = UserStatus.Active };

        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(repId.ToString());

        var allUsers = new List<User> { repUser, student1 };
        _contextMock.Setup(c => c.Users).Returns(allUsers.BuildMockDbSet().Object);

        // Batch submitted by another representative — the shared dataset counts it anyway.
        var batch1 = new ImportBatch { Id = 1, SubmittedById = 999, Status = ImportBatchStatus.Approved };
        var rows = new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatchId = 1, ImportBatch = batch1, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted },
        };
        _contextMock.Setup(c => c.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);

        var cls = new Class
        {
            Id = 20,
            Name = "Class 1",
            Enrollments = new List<Enrollment>
            {
                new() { Id = 1, StudentId = 101, Status = EnrollmentStatus.Active }
            }
        };

        var course = new Course
        {
            Id = 5,
            Name = "Course 1",
            Level = CourseLevel.Beginner,
            Classes = new List<Class> { cls }
        };

        var programActive = new Program
        {
            Id = 1,
            Name = "Program Alpha",
            Description = "Alpha description",
            Status = ProgramStatus.Active,
            Courses = new List<Course> { course }
        };

        var programArchived = new Program
        {
            Id = 2,
            Name = "Program Beta Archived",
            Status = ProgramStatus.Archived,
            Courses = new List<Course>()
        };

        var programs = new List<Program> { programActive, programArchived };
        _contextMock.Setup(c => c.Programs).Returns(programs.BuildMockDbSet().Object);

        var handler = new GetHopeSchoolProgramsQueryHandler(_contextMock.Object, _currentUserMock.Object);

        // Act
        var result = await handler.Handle(new GetHopeSchoolProgramsQuery(), CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(1, result.TotalCount); // Only active program, archived is excluded
        Assert.Single(result.Items);
        var prog = result.Items[0];
        Assert.Equal("Program Alpha", prog.Name);
        Assert.Equal(1, prog.CourseCount);
        Assert.Equal(1, prog.ClassCount);
        Assert.Equal(1, prog.HopeSchoolStudentsEnrolled);

        Assert.Single(prog.Courses);
        var crs = prog.Courses[0];
        Assert.Equal("Course 1", crs.Name);
        Assert.Equal(1, crs.ClassCount);
        Assert.Equal(1, crs.EnrolledStudents);
    }

    [Fact]
    public async Task Handle_WithSearchTermAndPaging_FiltersAndPagesPrograms()
    {
        // Arrange
        const long repId = 10;
        var repUser = new User { Id = repId, FullName = "Rep User", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active };
        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(repId.ToString());

        var allUsers = new List<User> { repUser };
        _contextMock.Setup(c => c.Users).Returns(allUsers.BuildMockDbSet().Object);

        var rows = new List<ImportBatchRow>();
        _contextMock.Setup(c => c.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);

        var programs = new List<Program>
        {
            new() { Id = 1, Name = "Alpha IELTS", Status = ProgramStatus.Active, Courses = [], StartDate = new DateOnly(2026, 1, 10) },
            new() { Id = 2, Name = "Beta TOEFL", Status = ProgramStatus.Active, Courses = [], StartDate = new DateOnly(2026, 2, 10) },
            new() { Id = 3, Name = "Gamma IELTS Advanced", Status = ProgramStatus.Active, Courses = [], StartDate = new DateOnly(2026, 3, 10) },
        };
        _contextMock.Setup(c => c.Programs).Returns(programs.BuildMockDbSet().Object);

        var handler = new GetHopeSchoolProgramsQueryHandler(_contextMock.Object, _currentUserMock.Object);

        // Act - search IELTS with pageSize 1 (default sort is start-date descending)
        var result = await handler.Handle(
            new GetHopeSchoolProgramsQuery(SearchTerm: "ielts", PageNumber: 1, PageSize: 1),
            CancellationToken.None);

        // Assert
        Assert.Equal(2, result.TotalCount); // Alpha IELTS and Gamma IELTS Advanced
        Assert.Single(result.Items);
        Assert.Equal("Gamma IELTS Advanced", result.Items[0].Name);
        Assert.Equal(1, result.PageNumber);
        Assert.Equal(1, result.PageSize);
    }

    [Fact]
    public async Task Handle_WithStatusFilter_ReturnsOnlyMatchingStatusPrograms()
    {
        // Arrange
        const long repId = 10;
        var repUser = new User { Id = repId, FullName = "Rep User", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active };
        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(repId.ToString());

        var allUsers = new List<User> { repUser };
        _contextMock.Setup(c => c.Users).Returns(allUsers.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.ImportBatchRows).Returns(new List<ImportBatchRow>().BuildMockDbSet().Object);

        var programs = new List<Program>
        {
            new() { Id = 1, Name = "Active Program", Status = ProgramStatus.Active, Courses = [] },
            new() { Id = 2, Name = "Draft Program", Status = ProgramStatus.Draft, Courses = [] },
            new() { Id = 3, Name = "Completed Program", Status = ProgramStatus.Completed, Courses = [] },
        };
        _contextMock.Setup(c => c.Programs).Returns(programs.BuildMockDbSet().Object);

        var handler = new GetHopeSchoolProgramsQueryHandler(_contextMock.Object, _currentUserMock.Object);

        // Act - filter for Completed only
        var result = await handler.Handle(
            new GetHopeSchoolProgramsQuery(Status: "Completed"),
            CancellationToken.None);

        // Assert
        Assert.Equal(1, result.TotalCount);
        Assert.Equal("Completed Program", result.Items[0].Name);
        Assert.Equal("Completed", result.Items[0].Status);
    }

    [Fact]
    public async Task Handle_DefaultStatus_ReturnsOnlyActivePrograms_NeverDrafts()
    {
        const long repId = 10;
        var repUser = new User { Id = repId, FullName = "Rep User", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active };
        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(repId.ToString());
        _contextMock.Setup(c => c.Users).Returns(new List<User> { repUser }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.ImportBatchRows).Returns(new List<ImportBatchRow>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Programs).Returns(new List<Program>
        {
            new() { Id = 1, Name = "Active Program", Status = ProgramStatus.Active, Courses = [] },
            new() { Id = 2, Name = "Draft Program", Status = ProgramStatus.Draft, Courses = [] },
        }.BuildMockDbSet().Object);
        var handler = new GetHopeSchoolProgramsQueryHandler(_contextMock.Object, _currentUserMock.Object);

        var result = await handler.Handle(new GetHopeSchoolProgramsQuery(Status: "All"), CancellationToken.None);

        var program = Assert.Single(result.Items);
        Assert.Equal("Active Program", program.Name);
    }

    [Fact]
    public async Task Handle_WithHasEnrolledStudentsFilter_ReturnsOnlyMatchingPrograms()
    {
        // Arrange
        const long repId = 10;
        var repUser = new User { Id = repId, FullName = "Rep User", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active };
        var student1 = new User { Id = 101, FullName = "Alice", Role = UserRole.Student, Status = UserStatus.Active };
        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(repId.ToString());

        var allUsers = new List<User> { repUser, student1 };
        _contextMock.Setup(c => c.Users).Returns(allUsers.BuildMockDbSet().Object);

        var batch1 = new ImportBatch { Id = 1, SubmittedById = repId, Status = ImportBatchStatus.Approved };
        var rows = new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatchId = 1, ImportBatch = batch1, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted },
        };
        _contextMock.Setup(c => c.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);

        var clsWithStudent = new Class
        {
            Id = 20,
            Name = "Class 1",
            Enrollments = new List<Enrollment>
            {
                new() { Id = 1, StudentId = 101, Status = EnrollmentStatus.Active }
            }
        };

        var courseWithStudent = new Course { Id = 5, Name = "Course 1", Classes = [clsWithStudent] };
        var progWithStudents = new Program { Id = 1, Name = "Program With Students", Status = ProgramStatus.Active, Courses = [courseWithStudent] };
        var progWithoutStudents = new Program { Id = 2, Name = "Program Without Students", Status = ProgramStatus.Active, Courses = [] };

        var programs = new List<Program> { progWithStudents, progWithoutStudents };
        _contextMock.Setup(c => c.Programs).Returns(programs.BuildMockDbSet().Object);

        var handler = new GetHopeSchoolProgramsQueryHandler(_contextMock.Object, _currentUserMock.Object);

        // Act - filter for programs WITH enrolled students
        var withResult = await handler.Handle(
            new GetHopeSchoolProgramsQuery(HasEnrolledStudents: true),
            CancellationToken.None);

        // Act - filter for programs WITHOUT enrolled students
        var withoutResult = await handler.Handle(
            new GetHopeSchoolProgramsQuery(HasEnrolledStudents: false),
            CancellationToken.None);

        // Assert
        Assert.Equal(1, withResult.TotalCount);
        Assert.Equal(1, withResult.Items[0].Id);

        Assert.Equal(1, withoutResult.TotalCount);
        Assert.Equal(2, withoutResult.Items[0].Id);
    }

    [Fact]
    public async Task Handle_WithSortByMostStudents_ReturnsProgramsSortedByEnrolledStudentsDescending()
    {
        // Arrange
        const long repId = 10;
        var repUser = new User { Id = repId, FullName = "Rep User", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active };
        var student1 = new User { Id = 101, FullName = "Student 1", Role = UserRole.Student, Status = UserStatus.Active };
        var student2 = new User { Id = 102, FullName = "Student 2", Role = UserRole.Student, Status = UserStatus.Active };

        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(repId.ToString());

        var allUsers = new List<User> { repUser, student1, student2 };
        _contextMock.Setup(c => c.Users).Returns(allUsers.BuildMockDbSet().Object);

        var batch = new ImportBatch { Id = 1, SubmittedById = repId, Status = ImportBatchStatus.Approved };
        var rows = new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatch = batch, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted },
            new() { Id = 2, ImportBatch = batch, CreatedUserId = 102, ReviewStatus = ImportRowReviewStatus.Accepted },
        };
        _contextMock.Setup(c => c.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);

        // Program A: 0 students
        var progA = new Program { Id = 1, Name = "Program A", Status = ProgramStatus.Active, Courses = [] };

        // Program B: 2 students
        var enrollmentsB = new List<Enrollment>
        {
            new() { Id = 1, StudentId = 101, Status = EnrollmentStatus.Active },
            new() { Id = 2, StudentId = 102, Status = EnrollmentStatus.Active },
        };
        var classB = new Class { Id = 10, Name = "Class B", Status = ClassStatus.InProgress, Enrollments = enrollmentsB };
        var courseB = new Course { Id = 100, Name = "Course B", Classes = [classB] };
        var progB = new Program { Id = 2, Name = "Program B", Status = ProgramStatus.Active, Courses = [courseB] };

        // Program C: 1 student
        var enrollmentsC = new List<Enrollment>
        {
            new() { Id = 3, StudentId = 101, Status = EnrollmentStatus.Active },
        };
        var classC = new Class { Id = 20, Name = "Class C", Status = ClassStatus.InProgress, Enrollments = enrollmentsC };
        var courseC = new Course { Id = 200, Name = "Course C", Classes = [classC] };
        var progC = new Program { Id = 3, Name = "Program C", Status = ProgramStatus.Active, Courses = [courseC] };

        var programs = new List<Program> { progA, progB, progC };
        _contextMock.Setup(c => c.Programs).Returns(programs.BuildMockDbSet().Object);

        var handler = new GetHopeSchoolProgramsQueryHandler(_contextMock.Object, _currentUserMock.Object);

        // Act
        var result = await handler.Handle(
            new GetHopeSchoolProgramsQuery(SortBy: "most-students"),
            CancellationToken.None);

        // Assert: Expected order is B (2 students), C (1 student), A (0 students)
        Assert.Equal(3, result.TotalCount);
        Assert.Equal("Program B", result.Items[0].Name);
        Assert.Equal(2, result.Items[0].HopeSchoolStudentsEnrolled);

        Assert.Equal("Program C", result.Items[1].Name);
        Assert.Equal(1, result.Items[1].HopeSchoolStudentsEnrolled);

        Assert.Equal("Program A", result.Items[2].Name);
        Assert.Equal(0, result.Items[2].HopeSchoolStudentsEnrolled);
    }

    [Fact]
    public async Task Handle_WithSortByStartDate_ReturnsProgramsSortedByStartDateDescending()
    {
        // Arrange
        const long repId = 10;
        var repUser = new User { Id = repId, FullName = "Rep User", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active };
        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(repId.ToString());

        _contextMock.Setup(c => c.Users).Returns(new List<User> { repUser }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.ImportBatchRows).Returns(new List<ImportBatchRow>().BuildMockDbSet().Object);

        var progOld = new Program { Id = 1, Name = "Old Program", Status = ProgramStatus.Active, StartDate = new DateOnly(2025, 1, 1), Courses = [] };
        var progNew = new Program { Id = 2, Name = "New Program", Status = ProgramStatus.Active, StartDate = new DateOnly(2026, 6, 1), Courses = [] };

        _contextMock.Setup(c => c.Programs).Returns(new List<Program> { progOld, progNew }.BuildMockDbSet().Object);

        var handler = new GetHopeSchoolProgramsQueryHandler(_contextMock.Object, _currentUserMock.Object);

        // Act
        var result = await handler.Handle(
            new GetHopeSchoolProgramsQuery(SortBy: "start-date"),
            CancellationToken.None);

        // Assert: Newest first
        Assert.Equal(2, result.TotalCount);
        Assert.Equal("New Program", result.Items[0].Name);
        Assert.Equal("Old Program", result.Items[1].Name);
    }
    [Fact]
    public async Task Handle_StudentEnrolledInTwoClassesOfSameCourse_CountsOneStudent()
    {
        SetupActor(10, UserRole.HopeSchoolRepresentative);
        var batch = new ImportBatch { Id = 1, Status = ImportBatchStatus.Approved };
        var rows = new List<ImportBatchRow> { new() { Id = 1, ImportBatch = batch, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted } };
        _contextMock.Setup(context => context.ImportBatchRows).Returns(rows.BuildMockDbSet().Object);
        var course = new Course { Id = 11, Name = "Original Course", Classes = [
            new Class { Id = 1, Name = "Original Class One", Enrollments = [new Enrollment { StudentId = 101, Status = EnrollmentStatus.Active }] },
            new Class { Id = 2, Name = "Original Class Two", Enrollments = [new Enrollment { StudentId = 101, Status = EnrollmentStatus.Active }] }
        ] };
        var programs = new List<Program> { new() { Id = 1, Name = "Original Program", Status = ProgramStatus.Active, Courses = [course] } };
        _contextMock.Setup(context => context.Programs).Returns(programs.BuildMockDbSet().Object);
        var result = await new GetHopeSchoolProgramsQueryHandler(_contextMock.Object, _currentUserMock.Object)
            .Handle(new(), CancellationToken.None);
        var program = Assert.Single(result.Items);
        Assert.Equal(2, program.ClassCount);
        Assert.Equal(1, program.HopeSchoolStudentsEnrolled);
        Assert.Equal(1, Assert.Single(program.Courses).EnrolledStudents);
    }

}
