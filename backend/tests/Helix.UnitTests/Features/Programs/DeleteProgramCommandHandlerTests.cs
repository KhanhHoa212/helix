using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Programs.Commands.DeleteProgram;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

public class DeleteProgramCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WhenProgramExistsAndNoConflicts_SetsStatusArchivedAndReturnsTrue()
    {
        // Arrange
        var program = new Program
        {
            Id = 12,
            Name = "Program To Archive",
            Status = ProgramStatus.Active
        };

        var programsMock = new List<Program> { program }.BuildMockDbSet();
        var enrollmentsMock = new List<Enrollment>().BuildMockDbSet();
        var classesMock = new List<Class>().BuildMockDbSet();
        var coursesMock = new List<Course>().BuildMockDbSet();

        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Enrollments).Returns(enrollmentsMock.Object);
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var handler = new DeleteProgramCommandHandler(_contextMock.Object);
        var command = new DeleteProgramCommand(12);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result);
        Assert.Equal(ProgramStatus.Archived, program.Status);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenProgramDoesNotExist_ThrowsNotFoundException()
    {
        // Arrange
        var programsMock = new List<Program>().BuildMockDbSet();
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);

        var handler = new DeleteProgramCommandHandler(_contextMock.Object);
        var command = new DeleteProgramCommand(999);

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenActiveStudentsExist_ThrowsConflictException()
    {
        // Arrange
        var program = new Program { Id = 1, Status = ProgramStatus.Active };
        var course = new Course { Id = 10, ProgramId = 1, Status = CourseStatus.Archived };
        var targetClass = new Class { Id = 100, CourseId = 10, Course = course, Status = ClassStatus.Completed };
        var enrollment = new Enrollment { Id = 1000, ClassId = 100, Class = targetClass, Status = EnrollmentStatus.Active };

        var programsMock = new List<Program> { program }.BuildMockDbSet();
        var enrollmentsMock = new List<Enrollment> { enrollment }.BuildMockDbSet();

        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Enrollments).Returns(enrollmentsMock.Object);

        var handler = new DeleteProgramCommandHandler(_contextMock.Object);
        var command = new DeleteProgramCommand(1);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("học viên đang theo học", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenActiveClassesExist_ThrowsConflictException()
    {
        // Arrange
        var program = new Program { Id = 1, Status = ProgramStatus.Active };
        var course = new Course { Id = 10, ProgramId = 1 };
        var activeClass = new Class { Id = 100, CourseId = 10, Course = course, Status = ClassStatus.InProgress };

        var programsMock = new List<Program> { program }.BuildMockDbSet();
        var enrollmentsMock = new List<Enrollment>().BuildMockDbSet();
        var classesMock = new List<Class> { activeClass }.BuildMockDbSet();

        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Enrollments).Returns(enrollmentsMock.Object);
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);

        var handler = new DeleteProgramCommandHandler(_contextMock.Object);
        var command = new DeleteProgramCommand(1);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("vẫn còn lớp học đang mở hoặc đang trong quá trình giảng dạy", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenActiveCoursesExist_ThrowsConflictException()
    {
        // Arrange
        var program = new Program { Id = 1, Status = ProgramStatus.Active };
        var activeCourse = new Course { Id = 10, ProgramId = 1, Status = CourseStatus.Active };

        var programsMock = new List<Program> { program }.BuildMockDbSet();
        var enrollmentsMock = new List<Enrollment>().BuildMockDbSet();
        var classesMock = new List<Class>().BuildMockDbSet();
        var coursesMock = new List<Course> { activeCourse }.BuildMockDbSet();

        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Enrollments).Returns(enrollmentsMock.Object);
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);

        var handler = new DeleteProgramCommandHandler(_contextMock.Object);
        var command = new DeleteProgramCommand(1);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("vẫn còn khóa học trực thuộc đang hoạt động", ex.Message);
    }
}
