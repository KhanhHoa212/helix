using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.Queries.GetCourseById;
using Helix.Application.Features.Courses.Queries.GetCourses;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Common;
using MockQueryable.Moq;
using Moq;
using AcademicProgram = Helix.Domain.Entities.Program;

namespace Helix.UnitTests.Features.Courses;

public class CourseSetupSummaryTests
{
    [Theory]
    [InlineData(ProgramStatus.Active, CourseStatus.Active, true)]
    [InlineData(ProgramStatus.Draft, CourseStatus.Active, true)]
    [InlineData(ProgramStatus.Completed, CourseStatus.Active, false)]
    [InlineData(ProgramStatus.Archived, CourseStatus.Active, false)]
    [InlineData(ProgramStatus.Active, CourseStatus.Archived, false)]
    public async Task ListAndDetail_UseSameParentAndScheduleScope(ProgramStatus status, CourseStatus courseStatus, bool open)
    {
        var parent = new AcademicProgram { Id = 1, Name = "Program", Status = status };
        var course = new Course { Id = 1, Name = "Course", Program = parent, ProgramId = 1, Status = courseStatus };
        Class Item(long id, ClassStatus classStatus, long? mentor = null) => new()
        {
            Id = id, Name = $"Class {id}", Course = course, CourseId = 1,
            Status = classStatus, MentorId = mentor, Capacity = 20,
            Mentor = mentor.HasValue ? new User { Id = mentor.Value, Role = UserRole.Mentor, Status = UserStatus.Active } : null
        };
        var missing = Item(1, ClassStatus.Upcoming);
        var whitespace = Item(2, ClassStatus.InProgress, 10);
        whitespace.SchedulePattern = "   ";
        var structured = Item(3, ClassStatus.Upcoming, 10);
        structured.ScheduleSlots = new List<ClassScheduleSlot> { new(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 0)) };
        course.Classes = new List<Class> { missing, whitespace, structured, Item(4, ClassStatus.Completed), Item(5, ClassStatus.Archived) };
        parent.Courses = new List<Course> { course };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Courses).Returns(new List<Course> { course }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Classes).Returns(course.Classes.AsQueryable().BuildMockDbSet().Object);
        var clock = new FrozenClock();
        var list = await new GetCoursesQueryHandler(context.Object, clock, TestActors.CurrentUser(UserRole.Coordinator).Object).Handle(new GetCoursesQuery(), CancellationToken.None);
        var detail = await new GetCourseByIdQueryHandler(context.Object, clock, TestActors.CurrentUser(UserRole.Coordinator).Object).Handle(new GetCourseByIdQuery(1), CancellationToken.None);
        var summary = Assert.Single(list.Items);
        Assert.Equal(5, summary.ClassesCount);
        Assert.Equal(5, detail.ClassesCount);
        Assert.Equal(4, detail.Classes.Count);
        Assert.Equal(open ? 1 : 0, summary.ClassesMissingMentorCount);
        Assert.Equal(open ? 2 : 0, summary.ClassesMissingScheduleCount);
        Assert.Equal(summary.ClassesMissingMentorCount, detail.ClassesMissingMentorCount);
        Assert.Equal(summary.ClassesMissingScheduleCount, detail.ClassesMissingScheduleCount);
        Assert.Equal(open ? 3 : 0, detail.OperationalClassesCount);
        Assert.Equal(open ? 2 : 0, detail.AssignedMentorsCount);
        Assert.Equal(open ? 1 : 0, detail.ScheduledClassesCount);
        Assert.Equal(open ? 2 : 0, detail.ReadinessIssues.Count);
    }
}
