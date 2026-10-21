using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Commands.ArchiveClass;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Courses.Commands.ArchiveCourse;
using Helix.Application.Features.Programs.Commands.ArchiveProgram;
using Helix.Application.Features.Programs.Commands.UpdateProgram;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

using Program = Helix.Domain.Entities.Program;

public class AcademicLifecyclePolicyTests
{
    public AcademicLifecyclePolicyTests()
    {
        _context.Setup(c => c.ExecuteProgramConfigurationAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, Func<CancellationToken, Task>, CancellationToken>((_, operation, token) => operation(token));
    }

    private static readonly DateTime Now = new(2026, 10, 6, 12, 0, 0, DateTimeKind.Utc); // 19:00 VN
    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly IDateTimeService _clock = Mock.Of<IDateTimeService>(c => c.UtcNow == Now);

    [Theory]
    [InlineData("class", SessionStatus.Upcoming, 19, true)]
    [InlineData("course", SessionStatus.Upcoming, 19, true)]
    [InlineData("program", SessionStatus.Upcoming, 19, true)]
    [InlineData("class", SessionStatus.Upcoming, 18, true)] // ongoing
    [InlineData("class", SessionStatus.Cancelled, 19, false)]
    [InlineData("class", SessionStatus.Upcoming, 17, false)] // ended
    [InlineData("class", SessionStatus.Done, 17, false)]
    public async Task Archive_WithOpenSession_BlocksWithoutCancelling(string scope, SessionStatus status, int hour, bool blocked)
    {
        var program = new Program { Id = 1, Status = ProgramStatus.Active };
        var course = new Course { Id = 2, ProgramId = 1, Program = program, Status = CourseStatus.Archived };
        var classEntity = new Class { Id = 3, CourseId = 2, Course = course, Status = ClassStatus.Completed };
        var session = new Session
        {
            Id = 4,
            ClassId = 3,
            Class = classEntity,
            Status = status,
            SessionDate = new DateOnly(2026, 10, 6),
            StartTime = new TimeOnly(hour, 0),
            EndTime = new TimeOnly(hour + 1, 30)
        };
        _context.SetupGet(c => c.Programs).Returns(new List<Program> { program }.BuildMockDbSet().Object);
        _context.SetupGet(c => c.Courses).Returns(new List<Course> { course }.BuildMockDbSet().Object);
        _context.SetupGet(c => c.Classes).Returns(new List<Class> { classEntity }.BuildMockDbSet().Object);
        _context.SetupGet(c => c.Sessions).Returns(new List<Session> { session }.BuildMockDbSet().Object);
        _context.SetupGet(c => c.Enrollments).Returns(new List<Enrollment>().BuildMockDbSet().Object);
        // Archived course is intentionally changed to Active only for its own archive.
        if (scope == "course") course.Status = CourseStatus.Active;
        Func<Task> act = scope switch
        {
            "program" => async () => { await new ArchiveProgramCommandHandler(_context.Object, _clock).Handle(new(1), default); }
            ,
            "course" => async () => { await new ArchiveCourseCommandHandler(_context.Object, _clock).Handle(new(2), default); }
            ,
            _ => async () => { await new ArchiveClassCommandHandler(_context.Object, _clock).Handle(new(3), default); }
        };
        if (blocked)
        {
            var error = await Assert.ThrowsAsync<ConflictException>(act);
            Assert.Contains("session", error.Message);
            _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }
        else await act();
        Assert.Equal(status, session.Status);
    }

    [Theory]
    [InlineData(ClassStatus.Upcoming, false)]
    [InlineData(ClassStatus.InProgress, false)]
    [InlineData(ClassStatus.Completed, true)]
    public async Task CompleteProgram_WithUnresolvedClass_Rejects(ClassStatus status, bool hasFutureSession)
    {
        var child = new Class { Status = status };
        if (hasFutureSession) child.Sessions.Add(new Session
        {
            Status = SessionStatus.Upcoming,
            SessionDate = new DateOnly(2026, 10, 7),
            StartTime = new(19, 0),
            EndTime = new(20, 0)
        });
        var program = new Program
        {
            Id = 1,
            Status = ProgramStatus.Active,
            Courses = [new Course { Classes = [child] }]
        };
        _context.SetupGet(c => c.Programs).Returns(new List<Program> { program }.BuildMockDbSet().Object);
        await Assert.ThrowsAsync<ConflictException>(() => new UpdateProgramCommandHandler(_context.Object, _clock)
            .Handle(new(1, "Program", null, ProgramStatus.Completed, null, null, null), default));
        Assert.Equal(ProgramStatus.Active, program.Status);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(ProgramStatus.Draft, false)]
    [InlineData(ProgramStatus.Active, false)]
    [InlineData(ProgramStatus.Completed, true)]
    [InlineData(ProgramStatus.Archived, true)]
    public void RequireOpenProgram_UsesConfirmedLifecycle(ProgramStatus status, bool blocked)
    {
        if (blocked) Assert.Throws<ConflictException>(() => AcademicDeliveryPolicy.RequireOpenProgram(status));
        else AcademicDeliveryPolicy.RequireOpenProgram(status);
    }
}
