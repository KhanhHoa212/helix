using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.Queries.GetClasses;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Common;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class ClassNavigatorSummaryTests
{
    private static Class Configured() => new()
    {
        Id = 10,
        Name = "Reading",
        Status = ClassStatus.Upcoming,
        Course = new Course
        {
            Status = CourseStatus.Active,
            Program = new()
            {
                Status = ProgramStatus.Active,
                StartDate = new(2026, 1, 1),
                EndDate = new(2026, 12, 31)
            }
        },
        MentorId = 7,
        Mentor = new User { Id = 7, FullName = "Assigned mentor", Role = UserRole.Mentor, Status = UserStatus.Active },
        StartDate = new(2026, 10, 1),
        EndDate = new(2026, 12, 1),
        Sessions = [new Session { Id = 1, Status = SessionStatus.Upcoming, SessionDate = new(2026, 11, 1) }]
    };

    private static async Task<IReadOnlyList<ClassSetupIssueFilter>> GetIssues(Class item)
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.Classes).Returns(new[] { item }.BuildMockDbSet().Object);
        // This read test must retain missing program dates; the command fixture
        // hydrates them automatically and would erase the condition under test.
        context.Setup(c => c.Users).Returns(new[]
        {
            new User { Id = 999, Role = UserRole.Coordinator, Status = UserStatus.Active }
        }.BuildMockDbSet().Object);
        var actor = Mock.Of<ICurrentUserService>(u => u.IsAuthenticated && u.UserId == "999");
        var handler = new GetClassesQueryHandler(context.Object, new FrozenClock(), actor);

        var result = await handler.Handle(new GetClassesQuery(), CancellationToken.None);

        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        return Assert.Single(result.Items).SetupIssues!;
    }

    [Theory]
    [InlineData("programCompleted")]
    [InlineData("programArchived")]
    [InlineData("programDraft")]
    [InlineData("courseArchived")]
    [InlineData("classCompleted")]
    [InlineData("classArchived")]
    public async Task Handle_WithNonOperationalScope_DoesNotReportSetupIncidents(string scope)
    {
        var item = Configured();
        item.Mentor = null;
        item.MentorId = null;
        item.StartDate = null;
        item.EndDate = null;
        item.Sessions.Clear();
        switch (scope)
        {
            case "programCompleted": item.Course.Program.Status = ProgramStatus.Completed; break;
            case "programArchived": item.Course.Program.Status = ProgramStatus.Archived; break;
            case "programDraft": item.Course.Program.Status = ProgramStatus.Draft; break;
            case "courseArchived": item.Course.Status = CourseStatus.Archived; break;
            case "classCompleted": item.Status = ClassStatus.Completed; break;
            case "classArchived": item.Status = ClassStatus.Archived; break;
        }

        Assert.Empty(await GetIssues(item));
    }

    [Theory]
    [InlineData("missing")]
    [InlineData("inactive")]
    [InlineData("wrongRole")]
    public async Task Handle_WithInvalidMentor_ReportsMentorEvenWhenANameIsPresent(string reason)
    {
        var item = Configured();
        if (reason == "missing") { item.MentorId = null; item.Mentor = null; }
        if (reason == "inactive") item.Mentor!.Status = UserStatus.Inactive;
        if (reason == "wrongRole") item.Mentor!.Role = UserRole.Student;

        Assert.Equal(new[] { ClassSetupIssueFilter.Mentor }, await GetIssues(item));
    }

    [Theory]
    [InlineData("missingStart")]
    [InlineData("missingEnd")]
    [InlineData("reversed")]
    [InlineData("outsideProgram")]
    [InlineData("missingProgramDates")]
    public async Task Handle_WithInvalidPeriod_ReportsPeriod(string reason)
    {
        var item = Configured();
        switch (reason)
        {
            case "missingStart": item.StartDate = null; break;
            case "missingEnd": item.EndDate = null; break;
            case "reversed": item.EndDate = new(2026, 9, 1); break;
            case "outsideProgram": item.EndDate = new(2027, 1, 1); break;
            case "missingProgramDates": item.Course.Program.EndDate = null; break;
        }

        Assert.Equal(new[] { ClassSetupIssueFilter.Period }, await GetIssues(item));
    }

    [Fact]
    public async Task Handle_WithIndividualSessions_DoesNotRequireWeeklyTemplate()
    {
        Assert.Empty(await GetIssues(Configured()));
    }

    [Fact]
    public async Task Handle_WithOnlyCancelledSessionsAndNoTemplate_ReportsSchedule()
    {
        var item = Configured();
        item.Sessions.Single().Status = SessionStatus.Cancelled;

        Assert.Equal(new[] { ClassSetupIssueFilter.Schedule }, await GetIssues(item));
    }

    [Fact]
    public async Task Handle_WithSavedTemplateAndNoSessions_MatchesExistingSetupFilter()
    {
        var item = Configured();
        item.Sessions.Clear();
        item.ScheduleSlots = [new(DayOfWeek.Tuesday, new(17, 0), new(18, 0))];

        Assert.Empty(await GetIssues(item));
    }

    [Theory]
    [InlineData(ClassSetupIssueFilter.Mentor)]
    [InlineData(ClassSetupIssueFilter.Period)]
    [InlineData(ClassSetupIssueFilter.Schedule)]
    public async Task Handle_WithMultipleGaps_ReturnsSameIssueSetAsActionCenter(ClassSetupIssueFilter filter)
    {
        var item = Configured();
        item.MentorId = null;
        item.Mentor = null;
        item.EndDate = null;
        item.Sessions.Clear();

        var issues = await GetIssues(item);

        Assert.Equal(3, issues.Count);
        Assert.Contains(filter, issues);
        Assert.Single(ClassSetupIssues.Filter(ClassSetupIssues.Operational(new[] { item }.AsQueryable()), filter));
    }
}
