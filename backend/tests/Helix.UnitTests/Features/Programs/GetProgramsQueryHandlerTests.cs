using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Programs.Queries.GetPrograms;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;
using Helix.UnitTests.Common;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

public class GetProgramsQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WithStatusFilter_ReturnsFilteredPagedPrograms()
    {
        // Arrange
        var programList = new List<Program>
        {
            new() { Id = 1, Name = "Program Active 1", Status = ProgramStatus.Active, Courses = new List<Course>() },
            new() { Id = 2, Name = "Program Draft 1", Status = ProgramStatus.Draft, Courses = new List<Course>() },
            new() { Id = 3, Name = "Program Active 2", Status = ProgramStatus.Active, Courses = new List<Course>() },
        };

        var programsMock = programList.BuildMockDbSet();
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);

        var handler = CreateHandler(_contextMock, UserRole.Coordinator);
        var query = new GetProgramsQuery(Status: ProgramStatus.Active, PageNumber: 1, PageSize: 10);

        // Act
        var result = await handler.Handle(query, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(2, result.TotalCount);
        Assert.Equal(2, result.Items.Count);
        Assert.All(result.Items, item => Assert.Equal(ProgramStatus.Active, item.Status));
    }

    [Fact]
    public async Task Handle_WithSearchTerm_ReturnsMatchingPrograms()
    {
        // Arrange
        var programList = new List<Program>
        {
            new() { Id = 1, Name = "IELTS Preparation", Description = "Focus on IELTS", Status = ProgramStatus.Active, Courses = new List<Course>() },
            new() { Id = 2, Name = "Basic English", Description = "Beginner course", Status = ProgramStatus.Active, Courses = new List<Course>() },
        };

        var programsMock = programList.BuildMockDbSet();
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);

        var handler = CreateHandler(_contextMock, UserRole.Coordinator);
        var query = new GetProgramsQuery(SearchTerm: "ielts", PageNumber: 1, PageSize: 10);

        // Act
        var result = await handler.Handle(query, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(1, result.TotalCount);
        Assert.Equal("IELTS Preparation", result.Items[0].Name);
    }

    [Fact]
    public async Task Handle_WithOperationalData_ReturnsProgramReadinessSummary()
    {
        // Arrange
        var programList = new List<Program>
        {
            new()
            {
                Id = 1,
                Name = "Hope English",
                Status = ProgramStatus.Active,
                Courses = new List<Course>
                {
                    new()
                    {
                        Id = 10,
                        Name = "Elementary",
                        Classes = new List<Class>
                        {
                            new()
                            {
                                Id = 100,
                                Name = "ELE-01",
                                Capacity = 20,
                                MentorId = 7,
                                Mentor = new User { Id = 7, Role = UserRole.Mentor, Status = UserStatus.Active },
                                SchedulePattern = "Mon 18:00",
                                Enrollments = new List<Enrollment>
                                {
                                    new() { Id = 1, Status = EnrollmentStatus.Active },
                                    new() { Id = 2, Status = EnrollmentStatus.Dropped },
                                },
                                Sessions = new List<Session>
                                {
                                    new() { Id = 1, Status = SessionStatus.Upcoming },
                                    new() { Id = 2, Status = SessionStatus.Done },
                                },
                            },
                            new()
                            {
                                Id = 101,
                                Name = "ELE-02",
                                Capacity = 15,
                                MentorId = null,
                                SchedulePattern = null,
                            },
                        },
                    },
                },
            },
        };

        var programsMock = programList.BuildMockDbSet();
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);

        var handler = CreateHandler(_contextMock, UserRole.Coordinator);

        // Act
        var result = await handler.Handle(
            new GetProgramsQuery(PageNumber: 1, PageSize: 10),
            CancellationToken.None);

        // Assert
        var program = Assert.Single(result.Items);
        Assert.Equal(1, program.CoursesCount);
        Assert.Equal(2, program.ClassesCount);
        Assert.Equal(35, program.TotalCapacity);
        Assert.Equal(1, program.ActiveEnrollmentsCount);
        Assert.Equal(1, program.UpcomingSessionsCount);
        Assert.Equal(1, program.ClassesMissingMentorCount);
        Assert.Equal(1, program.ClassesMissingScheduleCount);
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.HopeSchoolRepresentative)]
    public async Task Handle_WhenNonStaff_NeverReturnsDraftProgramsEvenWhenFilteredByDraft(UserRole role)
    {
        // Arrange
        _contextMock.Setup(c => c.Programs).Returns(AllStatuses().BuildMockDbSet().Object);
        var handler = CreateHandler(_contextMock, role);

        // Act
        var unfiltered = await handler.Handle(new GetProgramsQuery(PageNumber: 1, PageSize: 10), CancellationToken.None);
        var draftOnly = await handler.Handle(
            new GetProgramsQuery(Status: ProgramStatus.Draft, PageNumber: 1, PageSize: 10),
            CancellationToken.None);

        // Assert
        Assert.Equal(3, unfiltered.TotalCount);
        Assert.DoesNotContain(unfiltered.Items, item => item.Status == ProgramStatus.Draft);
        Assert.Equal(
            new[] { ProgramStatus.Archived, ProgramStatus.Completed, ProgramStatus.Active },
            unfiltered.Items.Select(item => item.Status).ToArray());
        Assert.Empty(draftOnly.Items);
        Assert.Equal(0, draftOnly.TotalCount);
    }

    [Theory]
    [InlineData(UserRole.Admin)]
    [InlineData(UserRole.Coordinator)]
    public async Task Handle_WhenAdminOrCoordinator_ReturnsDraftPrograms(UserRole role)
    {
        // Arrange
        _contextMock.Setup(c => c.Programs).Returns(AllStatuses().BuildMockDbSet().Object);
        var handler = CreateHandler(_contextMock, role);

        // Act
        var unfiltered = await handler.Handle(new GetProgramsQuery(PageNumber: 1, PageSize: 10), CancellationToken.None);
        var draftOnly = await handler.Handle(
            new GetProgramsQuery(Status: ProgramStatus.Draft, PageNumber: 1, PageSize: 10),
            CancellationToken.None);

        // Assert
        Assert.Equal(4, unfiltered.TotalCount);
        Assert.Equal(1, Assert.Single(draftOnly.Items).Id);
    }

    private static List<Program> AllStatuses() => new()
    {
        new() { Id = 1, Name = "Draft", Status = ProgramStatus.Draft, Courses = new List<Course>() },
        new() { Id = 2, Name = "Active", Status = ProgramStatus.Active, Courses = new List<Course>() },
        new() { Id = 3, Name = "Completed", Status = ProgramStatus.Completed, Courses = new List<Course>() },
        new() { Id = 4, Name = "Archived", Status = ProgramStatus.Archived, Courses = new List<Course>() },
    };

    private static GetProgramsQueryHandler CreateHandler(Mock<IApplicationDbContext> context, UserRole role) =>
        new(
            context.Object,
            Moq.Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(c => c.UtcNow == new DateTime(2026, 10, 20, 0, 0, 0, DateTimeKind.Utc)),
            TestActors.CurrentUser(role).Object);
}
