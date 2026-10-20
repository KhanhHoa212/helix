using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Programs.Commands.UpdateProgram;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

public class UpdateProgramCommandHandlerTests
{
    public UpdateProgramCommandHandlerTests()
    {
        _contextMock.Setup(c => c.ExecuteProgramConfigurationAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, Func<CancellationToken, Task>, CancellationToken>((_, operation, token) => operation(token));
    }

    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WhenProgramExists_UpdatesAndReturnsProgramDto()
    {
        // Arrange
        var existingProgram = new Program
        {
            Id = 5,
            Name = "Old Name",
            Description = "Old Description",
            Status = ProgramStatus.Draft,
            StartDate = new DateOnly(2026, 1, 1),
            EndDate = new DateOnly(2026, 6, 30),
            Courses = new List<Course>()
        };

        var programsMock = new List<Program> { existingProgram }.BuildMockDbSet();
        var usersMock = new List<User>().BuildMockDbSet();

        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var handler = new UpdateProgramCommandHandler(_contextMock.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));
        var command = new UpdateProgramCommand(
            5,
            "Updated English Program",
            "Updated Description",
            ProgramStatus.Active,
            new DateOnly(2026, 2, 1),
            new DateOnly(2026, 7, 31),
            "https://newlink.com"
        );

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(5, result.Id);
        Assert.Equal("Updated English Program", result.Name);
        Assert.Equal("Updated Description", result.Description);
        Assert.Equal(ProgramStatus.Active, result.Status);
        Assert.Equal(new DateOnly(2026, 2, 1), result.StartDate);
        Assert.Equal(new DateOnly(2026, 7, 31), result.EndDate);
        Assert.Equal("https://newlink.com", result.HopeSchoolLink);

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenProgramDoesNotExist_ThrowsNotFoundException()
    {
        // Arrange
        var programsMock = new List<Program>().BuildMockDbSet();
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);

        var handler = new UpdateProgramCommandHandler(_contextMock.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));
        var command = new UpdateProgramCommand(999, "Non-existent", null, ProgramStatus.Active, null, null, null);

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenProgramIsArchived_ThrowsConflictException()
    {
        var program = new Program { Id = 5, Status = ProgramStatus.Archived };
        _contextMock.SetupGet(item => item.Programs)
            .Returns(new List<Program> { program }.BuildMockDbSet().Object);
        var handler = new UpdateProgramCommandHandler(_contextMock.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));
        var command = new UpdateProgramCommand(
            program.Id,
            "Archived program",
            null,
            ProgramStatus.Draft,
            null,
            null,
            null);

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(command, CancellationToken.None));

        _contextMock.Verify(
            item => item.SaveChangesAsync(It.IsAny<CancellationToken>()),
            Times.Never);
    }

    [Fact]
    public async Task Handle_WithPaddedText_TrimsUpdatedFields()
    {
        var program = Existing();
        var (handler, context) = Arrange(program);
        var command = Command() with
        {
            Name = "  Program  ", Description = "  Description  ",
            HopeSchoolLink = "  https://school.example  "
        };

        var result = await handler.Handle(command, CancellationToken.None);

        Assert.Equal("Program", result.Name);
        Assert.Equal("Description", result.Description);
        Assert.Equal("https://school.example", result.HopeSchoolLink);
        Assert.Equal(result.Name, program.Name);
        Assert.Equal(result.Description, program.Description);
        Assert.Equal(result.HopeSchoolLink, program.HopeSchoolLink);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WithNullOptionalTextFields_PreservesPeriodAndCoordinator()
    {
        var program = Existing();
        var (handler, context) = Arrange(program);

        var result = await handler.Handle(Command(), CancellationToken.None);

        Assert.Null(program.Description);
        Assert.Equal(new DateOnly(2026, 1, 1), program.StartDate);
        Assert.Equal(new DateOnly(2026, 6, 30), program.EndDate);
        Assert.Null(program.HopeSchoolLink);
        Assert.Null(result.Description);
        Assert.Equal(program.StartDate, result.StartDate);
        Assert.Equal(program.EndDate, result.EndDate);
        Assert.Null(result.HopeSchoolLink);
        Assert.Equal(10L, program.CoordinatorId);
        Assert.Equal(10L, result.CoordinatorId);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WithExistingCoordinator_ReassignsCoordinatorId()
    {
        var program = Existing();
        var (handler, context) = Arrange(program, new User { Id = 20, FullName = "New Coordinator", Role = UserRole.Coordinator });

        var result = await handler.Handle(Command() with { CoordinatorId = 20 }, CancellationToken.None);

        Assert.Equal(20L, program.CoordinatorId);
        Assert.Equal(20L, result.CoordinatorId);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WithMissingCoordinator_RejectsWithoutSaving()
    {
        var program = Existing();
        var (handler, context) = Arrange(program);

        await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(Command() with { CoordinatorId = 999 }, CancellationToken.None));
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenSaveFails_PropagatesException()
    {
        var (handler, context) = Arrange(Existing());
        var failure = new InvalidOperationException("Mock save failure");
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(failure);

        var actual = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            handler.Handle(Command(), CancellationToken.None));

        Assert.Same(failure, actual);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WithRelatedClasses_ReturnsCorrectSummary()
    {
        var program = Existing();
        program.Coordinator = new User { Id = 10, FullName = "Current Coordinator" };
        program.Courses.Add(new Course
        {
            Classes = new List<Class>
            {
                new()
                {
                    Capacity = 20, MentorId = null, SchedulePattern = null,
                    Enrollments = new List<Enrollment> { new() { Status = EnrollmentStatus.Active } },
                    Sessions = new List<Session> { new() { Status = SessionStatus.Upcoming } }
                },
                new()
                {
                    Capacity = 30, MentorId = 20, SchedulePattern = "Monday",
                    Sessions = new List<Session> { new() { Status = SessionStatus.Cancelled } }
                }
            }
        });
        var (handler, context) = Arrange(program);

        var result = await handler.Handle(Command(), CancellationToken.None);

        Assert.Equal(1, result.CoursesCount);
        Assert.Equal(2, result.ClassesCount);
        Assert.Equal(50, result.TotalCapacity);
        Assert.Equal(1, result.ActiveEnrollmentsCount);
        Assert.Equal(1, result.UpcomingSessionsCount);
        Assert.Equal(1, result.ClassesMissingMentorCount);
        Assert.Equal(1, result.ClassesMissingScheduleCount);
        Assert.Equal("Current Coordinator", result.CoordinatorName);
        Assert.Equal(program.CreatedAt, result.CreatedAt);
        Assert.Equal(program.UpdatedAt, result.UpdatedAt);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    private static Program Existing() => new()
    {
        Id = 5, Name = "Old Name", Description = "Old Description",
        HopeSchoolLink = "Old reference", Status = ProgramStatus.Draft,
        CoordinatorId = 10, StartDate = new DateOnly(2026, 1, 1),
        EndDate = new DateOnly(2026, 6, 30)
    };

    private static UpdateProgramCommand Command() =>
        new(5, "Program", null, ProgramStatus.Draft, new(2026, 1, 1), new(2026, 6, 30), null);

    private static (UpdateProgramCommandHandler Handler, Mock<IApplicationDbContext> Context)
        Arrange(Program program, params User[] users)
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.ExecuteProgramConfigurationAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, Func<CancellationToken, Task>, CancellationToken>((_, operation, token) => operation(token));
        context.SetupGet(c => c.Programs)
            .Returns(new List<Program> { program }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Users).Returns(users.ToList().BuildMockDbSet().Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var clock = Mock.Of<IDateTimeService>(c =>
            c.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc));
        return (new UpdateProgramCommandHandler(context.Object, clock), context);
    }
}
