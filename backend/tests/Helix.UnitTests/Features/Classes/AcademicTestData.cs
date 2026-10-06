using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

/// <summary>Existing mocked EF fixtures do not hydrate Include navigation properties.</summary>
internal static class AcademicTestData
{
    public static IDateTimeService Clock => Mock.Of<IDateTimeService>(c =>
        c.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc));

    public static void Prepare(Mock<IApplicationDbContext> mock)
    {
        var context = mock.Object;
        if (context.Sessions is null)
            mock.SetupGet(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        foreach (var course in context.Courses?.AsQueryable().ToList() ?? [])
            course.Program ??= new Helix.Domain.Entities.Program { Id = course.ProgramId, Status = ProgramStatus.Active };
        var classes = context.Classes?.AsQueryable().ToList() ?? [];
        foreach (var item in classes)
        {
            item.Course ??= new Course { Id = item.CourseId, Status = CourseStatus.Active };
            item.Course.Program ??= new Helix.Domain.Entities.Program { Id = item.Course.ProgramId, Status = ProgramStatus.Active };
            if (item.MentorId.HasValue)
                item.Mentor ??= context.Users?.AsQueryable().FirstOrDefault(u => u.Id == item.MentorId)
                    ?? new User { Id = item.MentorId.Value, Role = UserRole.Mentor, Status = UserStatus.Active };
        }
        foreach (var session in context.Sessions!.AsQueryable().ToList())
            session.Class ??= classes.FirstOrDefault(c => c.Id == session.ClassId)
                ?? new Class { Id = session.ClassId, Course = new Course { Program = new Helix.Domain.Entities.Program { Status = ProgramStatus.Active } } };
    }
}
