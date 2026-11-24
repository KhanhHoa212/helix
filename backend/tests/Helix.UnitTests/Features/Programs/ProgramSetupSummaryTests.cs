using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Programs.Queries.GetProgramById;
using Helix.Application.Features.Programs.Queries.GetPrograms;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Common;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

public class ProgramSetupSummaryTests
{
    [Theory]
    [InlineData(ProgramStatus.Active, 1, 2)]
    [InlineData(ProgramStatus.Draft, 1, 2)]
    [InlineData(ProgramStatus.Completed, 0, 0)]
    [InlineData(ProgramStatus.Archived, 0, 0)]
    public async Task Handle_ListAndDetail_UseSameSetupScope(
        ProgramStatus status, int missingMentor, int missingSchedule)
    {
        var program = new Program { Id = 1, Name = "English", Status = status };
        var course = new Course
        {
            Id = 1, ProgramId = 1, Program = program,
            Name = "Foundation", Status = CourseStatus.Active
        };
        Class NewClass(long id, ClassStatus classStatus, long? mentor = null) => new()
        {
            Id = id, CourseId = course.Id, Course = course,
            Name = $"Class {id}", Status = classStatus, MentorId = mentor, Capacity = 10,
            Mentor = mentor.HasValue ? new User { Id = mentor.Value, Role = UserRole.Mentor, Status = UserStatus.Active } : null
        };
        var missingBoth = NewClass(1, ClassStatus.Upcoming);
        var whitespaceSchedule = NewClass(2, ClassStatus.InProgress, 10);
        whitespaceSchedule.SchedulePattern = "   ";
        var slotsConfigured = NewClass(3, ClassStatus.Upcoming, 10);
        slotsConfigured.ScheduleSlots = new List<ClassScheduleSlot>
        {
            new(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 0))
        };
        course.Classes = new List<Class>
        {
            missingBoth, whitespaceSchedule, slotsConfigured,
            NewClass(4, ClassStatus.Completed), NewClass(5, ClassStatus.Archived)
        };
        var archivedCourse = new Course
        {
            Id = 2, ProgramId = 1, Program = program,
            Name = "Archived course", Status = CourseStatus.Archived,
            Classes = new List<Class> { new() { Id = 6, Name = "Archived child", Status = ClassStatus.Upcoming, Capacity = 10 } }
        };
        program.Courses = new List<Course> { course, archivedCourse };
        foreach (var child in archivedCourse.Classes) { child.Course = archivedCourse; child.CourseId = archivedCourse.Id; }
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Programs).Returns(new List<Program> { program }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Courses).Returns(program.Courses.AsQueryable().BuildMockDbSet().Object);

        var directory = await new GetProgramsQueryHandler(context.Object, new FrozenClock(), TestActors.CurrentUser(UserRole.Coordinator).Object)
            .Handle(new GetProgramsQuery(), CancellationToken.None);
        var detail = await new GetProgramByIdQueryHandler(context.Object, new FrozenClock(), TestActors.CurrentUser(UserRole.Coordinator).Object)
            .Handle(new GetProgramByIdQuery(1), CancellationToken.None);

        var summary = Assert.Single(directory.Items);
        Assert.Equal(6, summary.ClassesCount);
        Assert.Equal(6, detail.ClassesCount);
        Assert.Equal(missingMentor, summary.ClassesMissingMentorCount);
        Assert.Equal(missingSchedule, summary.ClassesMissingScheduleCount);
        Assert.Equal(summary.ClassesMissingMentorCount, detail.ClassesMissingMentorCount);
        Assert.Equal(summary.ClassesMissingScheduleCount, detail.ClassesMissingScheduleCount);
        Assert.Equal(0, detail.Courses.Single(c => c.Id == 2).ClassesMissingMentorCount);
        Assert.Equal(0, detail.Courses.Single(c => c.Id == 2).ClassesMissingScheduleCount);
        Assert.Equal(missingSchedule, detail.ReadinessIssues.Count);
    }
}
