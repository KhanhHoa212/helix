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
        ConfigureScheduleLock(mock);
        var context = mock.Object;
        if (context.Sessions is null)
            mock.SetupGet(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        foreach (var course in context.Courses?.Where(_ => true).ToList() ?? [])
            course.Program ??= new Helix.Domain.Entities.Program { Id = course.ProgramId, Status = ProgramStatus.Active };
        var classes = context.Classes?.Where(_ => true).ToList() ?? [];
        foreach (var item in classes)
        {
            item.Course ??= new Course { Id = item.CourseId, Status = CourseStatus.Active };
            item.Course.Program ??= new Helix.Domain.Entities.Program { Id = item.Course.ProgramId, Status = ProgramStatus.Active };
            item.Course.Program.StartDate ??= new(2026, 1, 1);
            item.Course.Program.EndDate ??= new(2027, 12, 31);
            if (item.MentorId.HasValue)
                item.Mentor ??= context.Users?.Where(_ => true).FirstOrDefault(u => u.Id == item.MentorId)
                    ?? new User { Id = item.MentorId.Value, Role = UserRole.Mentor, Status = UserStatus.Active };
        }
        foreach (var session in context.Sessions!.AsQueryable().ToList())
            session.Class ??= classes.FirstOrDefault(c => c.Id == session.ClassId)
                ?? new Class { Id = session.ClassId, Course = new Course { Program = new Helix.Domain.Entities.Program { Status = ProgramStatus.Active } } };
    }

    public static void ConfigureScheduleLock(Mock<IApplicationDbContext> mock)
    {
        if (mock.Object.TimetableConfigurations is null)
            mock.SetupGet(c => c.TimetableConfigurations).Returns(new List<TimetableConfiguration>().BuildMockDbSet().Object);
        foreach (var item in mock.Object.Classes?.Where(_ => true).ToList() ?? [])
        {
            if (item.Course?.Program is { } program)
            {
                program.StartDate ??= new(2026, 1, 1);
                program.EndDate ??= new(2027, 12, 31);
            }
        }
        if (mock.Object.ClassMaterials is null)
            mock.SetupGet(c => c.ClassMaterials).Returns(new List<ClassMaterial>().BuildMockDbSet().Object);
        if (mock.Object.Assessments is null)
            mock.SetupGet(c => c.Assessments).Returns(new List<Assessment>().BuildMockDbSet().Object);
        if (mock.Object.QuestionBanks is null)
            mock.SetupGet(c => c.QuestionBanks).Returns(new List<QuestionBank>().BuildMockDbSet().Object);
        if (mock.Object.ImportBatches is null)
            mock.SetupGet(c => c.ImportBatches).Returns(new List<ImportBatch>().BuildMockDbSet().Object);
        if (mock.Object.AttendanceExports is null)
            mock.SetupGet(c => c.AttendanceExports).Returns(new List<AttendanceExport>().BuildMockDbSet().Object);
        mock.Setup(c => c.ExecuteProgramConfigurationAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, Func<CancellationToken, Task>, CancellationToken>((_, operation, token) => operation(token));
        if (mock.Object.AttendanceRecords is null)
            mock.SetupGet(c => c.AttendanceRecords).Returns(new List<AttendanceRecord>().BuildMockDbSet().Object);
        if (!mock.Setups.Any(s => s.Expression.Body is System.Linq.Expressions.MethodCallExpression call
                && call.Method.Name == nameof(IApplicationDbContext.ExecuteClassScheduleAsync)))
            mock.Setup(c => c.ExecuteClassScheduleAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns<long, Func<CancellationToken, Task>, CancellationToken>((id, operation, token) => operation(token));
        if (mock.Object.SessionMaterials is null)
            mock.SetupGet(c => c.SessionMaterials).Returns(new List<SessionMaterial>().BuildMockDbSet().Object);
        if (mock.Object.Assignments is null)
            mock.SetupGet(c => c.Assignments).Returns(new List<Assignment>().BuildMockDbSet().Object);
        if (mock.Object.Enrollments is null)
            mock.SetupGet(c => c.Enrollments).Returns(new List<Enrollment>().BuildMockDbSet().Object);
    }
}
