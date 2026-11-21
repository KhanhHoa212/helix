using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.Commands.CreateCourse;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Courses;

using Program = Helix.Domain.Entities.Program;

public class CreateCourseCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WithValidCommand_CreatesAndReturnsCourseDto()
    {
        // Arrange
        var program = new Program
        {
            Id = 1,
            Name = "Active Program",
            Status = ProgramStatus.Active
        };

        var programsMock = new List<Program> { program }.BuildMockDbSet();
        var courses = new List<Course>();
        var coursesMock = courses.BuildMockDbSet();

        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);
        _contextMock.Setup(c => c.Courses.Add(It.IsAny<Course>()))
            .Callback<Course>(c => courses.Add(c));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var handler = new CreateCourseCommandHandler(_contextMock.Object);
        var command = new CreateCourseCommand(
            1,
            "English Elementary A1",
            CourseLevel.Elementary,
            "Basic communication skills",
            "Introductory course for children"
        );

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(1, result.ProgramId);
        Assert.Equal("Active Program", result.ProgramName);
        Assert.Equal("English Elementary A1", result.Name);
        Assert.Equal(CourseLevel.Elementary, result.Level);
        Assert.Equal(CourseStatus.Active, result.Status);
        Assert.Equal(0, result.ClassesCount);

        _contextMock.Verify(c => c.Courses.Add(It.IsAny<Course>()), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenProgramDoesNotExist_ThrowsNotFoundException()
    {
        // Arrange
        var programsMock = new List<Program>().BuildMockDbSet();
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);

        var handler = new CreateCourseCommandHandler(_contextMock.Object);
        var command = new CreateCourseCommand(999, "Course Name", CourseLevel.Beginner, null, null);

        // Act & Assert (BR-07: Course must belong to a Program)
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenProgramIsArchived_ThrowsConflictException()
    {
        // Arrange
        var archivedProgram = new Program
        {
            Id = 2,
            Name = "Archived Program",
            Status = ProgramStatus.Archived
        };

        var programsMock = new List<Program> { archivedProgram }.BuildMockDbSet();
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);

        var handler = new CreateCourseCommandHandler(_contextMock.Object);
        var command = new CreateCourseCommand(2, "Course Name", CourseLevel.Beginner, null, null);

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenAuditScopeActive_EnrichesCreatedCourseId()
    {
        // Arrange
        var program = new Program { Id = 1, Name = "Active Program", Status = ProgramStatus.Active };
        var programsMock = new List<Program> { program }.BuildMockDbSet();
        var courses = new List<Course>();
        var coursesMock = courses.BuildMockDbSet();

        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);
        _contextMock.Setup(c => c.Courses.Add(It.IsAny<Course>()))
            .Callback<Course>(c =>
            {
                c.Id = 88;
                courses.Add(c);
            });
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var auditScope = new Helix.Application.Common.Security.AuditScope
        {
            Current = new AuditLog { Action = "Course.Created" }
        };

        var handler = new CreateCourseCommandHandler(_contextMock.Object, auditScope);
        var command = new CreateCourseCommand(1, "Course 88", CourseLevel.Beginner, null, null);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(88, result.Id);
        Assert.Equal("88", auditScope.Current.EntityId);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
    }
}
