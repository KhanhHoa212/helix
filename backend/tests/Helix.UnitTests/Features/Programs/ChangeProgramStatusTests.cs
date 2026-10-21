using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Programs.Commands.ArchiveProgram;
using Helix.Application.Features.Programs.Commands.RestoreProgram;
using Helix.Application.Features.Programs.Commands.UpdateProgram;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

/// <summary>The ten core scenarios reported in UT-ACAD-03, in UTCID order.</summary>
public class ChangeProgramStatusTests
{
    public ChangeProgramStatusTests()
    {
        _context.Setup(c => c.ExecuteProgramConfigurationAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, Func<CancellationToken, Task>, CancellationToken>((_, operation, token) => operation(token));
    }

    private static readonly DateTime Now = new(2026, 10, 6, 12, 0, 0, DateTimeKind.Utc);
    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly IDateTimeService _clock = Mock.Of<IDateTimeService>(c => c.UtcNow == Now);

    [Fact]
    public async Task Activate_WhenEligible_ChangesDraftToActive()
    {
        // Arrange
        var program = CreateProgram(ProgramStatus.Draft);
        ConfigureContext(program);

        // Act
        var result = await UpdateHandler().Handle(Command(program, ProgramStatus.Active), default);

        // Assert
        Assert.Equal(ProgramStatus.Active, program.Status);
        Assert.Equal(ProgramStatus.Active, result.Status);
        VerifySaved();
    }

    [Fact]
    public async Task Complete_WhenActivitiesResolved_ChangesActiveToCompleted()
    {
        // Arrange
        var program = CreateProgram(ProgramStatus.Active);
        var child = AddClass(program, ClassStatus.Completed);
        var enrollment = new Enrollment { Id = 4, ClassId = child.Id, Class = child, Status = EnrollmentStatus.Dropped };
        child.Enrollments.Add(enrollment);
        var session = AddSession(child, new DateOnly(2026, 10, 5), SessionStatus.Done);
        ConfigureContext(program);

        // Act
        var result = await UpdateHandler().Handle(Command(program, ProgramStatus.Completed), default);

        // Assert
        Assert.Equal(ProgramStatus.Completed, program.Status);
        Assert.Equal(ProgramStatus.Completed, result.Status);
        Assert.Equal(ClassStatus.Completed, child.Status);
        Assert.Equal(EnrollmentStatus.Dropped, enrollment.Status);
        Assert.Equal(SessionStatus.Done, session.Status);
        VerifySaved();
    }

    [Fact]
    public async Task Activate_WhenMentorSchedulesOverlap_RejectsWithoutSaving()
    {
        // Arrange
        var program = CreateProgram(ProgramStatus.Draft);
        var first = AddClass(program, ClassStatus.Upcoming);
        first.MentorId = 4;
        first.StartDate = new(2026, 10, 1);
        first.EndDate = new(2026, 12, 31);
        first.ScheduleSlots = [new(DayOfWeek.Tuesday, new(19, 0), new(20, 0))];
        var second = new Class
        {
            Id = 20, Name = "Second class", CourseId = first.CourseId, Course = first.Course,
            Status = ClassStatus.Upcoming, MentorId = 4,
            StartDate = first.StartDate, EndDate = first.EndDate,
            ScheduleSlots = [new(DayOfWeek.Tuesday, new(19, 0), new(20, 0))]
        };
        first.Course.Classes.Add(second);
        ConfigureContext(program);

        // Act
        var error = await Assert.ThrowsAsync<ConflictException>(() =>
            UpdateHandler().Handle(Command(program, ProgramStatus.Active), default));

        // Assert
        Assert.Contains("overlapping recurring schedule", error.Message);
        Assert.Equal(ProgramStatus.Draft, program.Status);
        Assert.Equal(ClassStatus.Upcoming, first.Status);
        Assert.Equal(ClassStatus.Upcoming, second.Status);
        VerifyNotSaved();
    }

    [Fact]
    public async Task Complete_WhenClassIsInProgress_RejectsWithoutSaving()
    {
        // Arrange
        var program = CreateProgram(ProgramStatus.Active);
        var child = AddClass(program, ClassStatus.InProgress);
        ConfigureContext(program);

        // Act
        await Assert.ThrowsAsync<ConflictException>(() =>
            UpdateHandler().Handle(Command(program, ProgramStatus.Completed), default));

        // Assert
        Assert.Equal(ProgramStatus.Active, program.Status);
        Assert.Equal(ClassStatus.InProgress, child.Status);
        VerifyNotSaved();
    }

    [Fact]
    public async Task Complete_WhenOnlyHistoricalMembershipRemains_PreservesStudentAccess()
    {
        // Arrange
        var program = CreateProgram(ProgramStatus.Active);
        var child = AddClass(program, ClassStatus.Completed);
        var enrollment = new Enrollment { Id = 4, ClassId = child.Id, Class = child, Status = EnrollmentStatus.Active };
        child.Enrollments.Add(enrollment);
        ConfigureContext(program);

        // Act
        await UpdateHandler().Handle(Command(program, ProgramStatus.Completed), default);

        // Assert
        Assert.Equal(ProgramStatus.Completed, program.Status);
        Assert.Equal(EnrollmentStatus.Active, enrollment.Status);
        VerifySaved();
    }

    [Fact]
    public async Task Complete_WhenFutureSessionRemains_RejectsWithoutCancellingSession()
    {
        // Arrange
        var program = CreateProgram(ProgramStatus.Active);
        var child = AddClass(program, ClassStatus.Completed);
        var session = AddSession(child, new DateOnly(2026, 10, 7), SessionStatus.Upcoming);
        ConfigureContext(program);

        // Act
        await Assert.ThrowsAsync<ConflictException>(() =>
            UpdateHandler().Handle(Command(program, ProgramStatus.Completed), default));

        // Assert
        Assert.Equal(ProgramStatus.Active, program.Status);
        Assert.Equal(SessionStatus.Upcoming, session.Status);
        VerifyNotSaved();
    }

    [Fact]
    public async Task Archive_WhenActivitiesResolved_ArchivesOnlyProgram()
    {
        // Arrange
        var program = CreateProgram(ProgramStatus.Completed);
        var child = AddClass(program, ClassStatus.Completed);
        child.Course.Status = CourseStatus.Archived;
        var session = AddSession(child, new DateOnly(2026, 10, 5), SessionStatus.Done);
        ConfigureContext(program);

        // Act
        var result = await new ArchiveProgramCommandHandler(_context.Object, _clock)
            .Handle(new(program.Id), default);

        // Assert
        Assert.True(result);
        Assert.Equal(ProgramStatus.Archived, program.Status);
        Assert.Equal(CourseStatus.Archived, child.Course.Status);
        Assert.Equal(ClassStatus.Completed, child.Status);
        Assert.Equal(SessionStatus.Done, session.Status);
        VerifySaved();
    }

    [Fact]
    public async Task Archive_WhenCourseIsActive_RejectsWithoutSaving()
    {
        // Arrange
        var program = CreateProgram(ProgramStatus.Completed);
        var child = AddClass(program, ClassStatus.Completed);
        ConfigureContext(program);

        // Act
        var error = await Assert.ThrowsAsync<ConflictException>(() =>
            new ArchiveProgramCommandHandler(_context.Object, _clock).Handle(new(program.Id), default));

        // Assert
        Assert.Contains("active courses", error.Message);
        Assert.Equal(ProgramStatus.Completed, program.Status);
        Assert.Equal(CourseStatus.Active, child.Course.Status);
        VerifyNotSaved();
    }

    [Fact]
    public async Task Restore_WhenArchived_RestoresAsDraft()
    {
        // Arrange
        var program = CreateProgram(ProgramStatus.Archived);
        ConfigureContext(program);

        // Act
        var result = await new RestoreProgramCommandHandler(_context.Object).Handle(new(program.Id), default);

        // Assert
        Assert.True(result);
        Assert.Equal(ProgramStatus.Draft, program.Status);
        VerifySaved();
    }

    [Fact]
    public async Task Update_WhenProgramIsArchived_RequiresRestoreBeforeEditing()
    {
        // Arrange
        var program = CreateProgram(ProgramStatus.Archived);
        ConfigureContext(program);

        // Act
        var error = await Assert.ThrowsAsync<ConflictException>(() =>
            UpdateHandler().Handle(Command(program, ProgramStatus.Active), default));

        // Assert
        Assert.Contains("restored", error.Message);
        Assert.Equal(ProgramStatus.Archived, program.Status);
        VerifyNotSaved();
    }

    private static Program CreateProgram(ProgramStatus status) => new() { Id = 1, Name = "Program", Status = status,
        StartDate = new(2026, 1, 1), EndDate = new(2027, 12, 31) };

    private static Class AddClass(Program program, ClassStatus status)
    {
        var course = new Course { Id = 2, Name = "Course", ProgramId = program.Id, Program = program, Status = CourseStatus.Active };
        var child = new Class { Id = 3, Name = "Class", CourseId = course.Id, Course = course, Status = status };
        course.Classes.Add(child);
        program.Courses.Add(course);
        return child;
    }

    private static Session AddSession(Class child, DateOnly date, SessionStatus status)
    {
        var session = new Session
        {
            Id = 5, ClassId = child.Id, Class = child, SessionDate = date,
            StartTime = new(19, 0), EndTime = new(20, 0), Status = status
        };
        child.Sessions.Add(session);
        return session;
    }

    private void ConfigureContext(Program program)
    {
        var courses = program.Courses.ToList();
        var classes = courses.SelectMany(c => c.Classes).ToList();
        _context.SetupGet(c => c.Programs).Returns(new List<Program> { program }.BuildMockDbSet().Object);
        _context.SetupGet(c => c.Courses).Returns(courses.BuildMockDbSet().Object);
        _context.SetupGet(c => c.Classes).Returns(classes.BuildMockDbSet().Object);
        _context.SetupGet(c => c.Sessions).Returns(classes.SelectMany(c => c.Sessions).ToList().BuildMockDbSet().Object);
        _context.SetupGet(c => c.Enrollments).Returns(classes.SelectMany(c => c.Enrollments).ToList().BuildMockDbSet().Object);
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
    }

    private UpdateProgramCommandHandler UpdateHandler() => new(_context.Object, _clock);

    private static UpdateProgramCommand Command(Program program, ProgramStatus status) =>
        new(program.Id, program.Name, null, status, program.StartDate, program.EndDate, null);

    private void VerifySaved() => _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);

    private void VerifyNotSaved() => _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
}
