using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Programs.Commands.ArchiveProgram;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

public class ArchiveProgramCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _context = new();

    public ArchiveProgramCommandHandlerTests()
    {
        _context.Setup(c => c.ExecuteProgramConfigurationAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, Func<CancellationToken, Task>, CancellationToken>((_, operation, token) => operation(token));
    }

    [Fact]
    public async Task Handle_WhenChildrenAreNotOperational_ArchivesProgram()
    {
        var program = new Program { Id = 12, Status = ProgramStatus.Completed };
        ConfigureContext(program);
        var handler = new ArchiveProgramCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        var result = await handler.Handle(new ArchiveProgramCommand(program.Id), CancellationToken.None);

        Assert.True(result);
        Assert.Equal(ProgramStatus.Archived, program.Status);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenProgramIsAlreadyArchived_ReturnsWithoutSaving()
    {
        var program = new Program { Id = 12, Status = ProgramStatus.Archived };
        ConfigureContext(program);
        var handler = new ArchiveProgramCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        var result = await handler.Handle(new ArchiveProgramCommand(program.Id), CancellationToken.None);

        Assert.True(result);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenActiveEnrollmentExists_ThrowsConflictException()
    {
        var program = new Program { Id = 12, Status = ProgramStatus.Active };
        var course = new Course { Id = 25, ProgramId = program.Id, Program = program };
        var targetClass = new Class { Id = 50, CourseId = course.Id, Course = course };
        var enrollment = new Enrollment
        {
            Id = 75,
            ClassId = targetClass.Id,
            Class = targetClass,
            Status = EnrollmentStatus.Active
        };
        ConfigureContext(program, enrollments: [enrollment]);
        var handler = new ArchiveProgramCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(new ArchiveProgramCommand(program.Id), CancellationToken.None));
    }

    [Theory]
    [InlineData(ClassStatus.Upcoming)]
    [InlineData(ClassStatus.InProgress)]
    public async Task Handle_WhenOperationalClassExists_ThrowsConflictException(ClassStatus status)
    {
        var program = new Program { Id = 12, Status = ProgramStatus.Active };
        var course = new Course { Id = 25, ProgramId = program.Id, Program = program };
        var targetClass = new Class
        {
            Id = 50,
            CourseId = course.Id,
            Course = course,
            Status = status
        };
        ConfigureContext(program, classes: [targetClass]);
        var handler = new ArchiveProgramCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(new ArchiveProgramCommand(program.Id), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenActiveCourseExists_ThrowsConflictException()
    {
        var program = new Program { Id = 12, Status = ProgramStatus.Active };
        ConfigureContext(
            program,
            courses: [new Course { Id = 25, ProgramId = program.Id, Status = CourseStatus.Active }]);
        var handler = new ArchiveProgramCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(new ArchiveProgramCommand(program.Id), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenProgramDoesNotExist_ThrowsNotFoundException()
    {
        ConfigureContext();
        var handler = new ArchiveProgramCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        await Assert.ThrowsAsync<NotFoundException>(
            () => handler.Handle(new ArchiveProgramCommand(999), CancellationToken.None));
    }

    private void ConfigureContext(
        Program? program = null,
        IReadOnlyCollection<Course>? courses = null,
        IReadOnlyCollection<Class>? classes = null,
        IReadOnlyCollection<Enrollment>? enrollments = null)
    {
        var programs = program == null ? new List<Program>() : [program];
        _context.SetupGet(item => item.Programs).Returns(programs.BuildMockDbSet().Object);
        _context.SetupGet(item => item.Courses)
            .Returns((courses ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.SetupGet(item => item.Classes)
            .Returns((classes ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.SetupGet(item => item.Enrollments)
            .Returns((enrollments ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.SetupGet(item => item.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        _context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
    }
}
