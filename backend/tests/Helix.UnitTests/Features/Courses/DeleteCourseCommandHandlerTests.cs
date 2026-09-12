using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.Commands.DeleteCourse;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Courses;

public class DeleteCourseCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WhenCourseExistsAndNoConflicts_SetsStatusArchivedAndReturnsTrue()
    {
        // Arrange
        var course = new Course
        {
            Id = 25,
            Name = "Course to Archive",
            Status = CourseStatus.Active
        };

        var coursesMock = new List<Course> { course }.BuildMockDbSet();
        var enrollmentsMock = new List<Enrollment>().BuildMockDbSet();
        var classesMock = new List<Class>().BuildMockDbSet();

        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);
        _contextMock.Setup(c => c.Enrollments).Returns(enrollmentsMock.Object);
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var handler = new DeleteCourseCommandHandler(_contextMock.Object);
        var command = new DeleteCourseCommand(25);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result);
        Assert.Equal(CourseStatus.Archived, course.Status);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenCourseDoesNotExist_ThrowsNotFoundException()
    {
        // Arrange
        var coursesMock = new List<Course>().BuildMockDbSet();
        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);

        var handler = new DeleteCourseCommandHandler(_contextMock.Object);
        var command = new DeleteCourseCommand(999);

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenActiveStudentsExist_ThrowsConflictException()
    {
        // Arrange
        var course = new Course { Id = 5, Status = CourseStatus.Active };
        var targetClass = new Class { Id = 50, CourseId = 5 };
        var enrollment = new Enrollment { Id = 500, ClassId = 50, Class = targetClass, Status = EnrollmentStatus.Active };

        var coursesMock = new List<Course> { course }.BuildMockDbSet();
        var enrollmentsMock = new List<Enrollment> { enrollment }.BuildMockDbSet();

        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);
        _contextMock.Setup(c => c.Enrollments).Returns(enrollmentsMock.Object);

        var handler = new DeleteCourseCommandHandler(_contextMock.Object);
        var command = new DeleteCourseCommand(5);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("học viên đang theo học", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenActiveClassesExist_ThrowsConflictException()
    {
        // Arrange
        var course = new Course { Id = 5, Status = CourseStatus.Active };
        var activeClass = new Class { Id = 50, CourseId = 5, Status = ClassStatus.InProgress };

        var coursesMock = new List<Course> { course }.BuildMockDbSet();
        var enrollmentsMock = new List<Enrollment>().BuildMockDbSet();
        var classesMock = new List<Class> { activeClass }.BuildMockDbSet();

        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);
        _contextMock.Setup(c => c.Enrollments).Returns(enrollmentsMock.Object);
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);

        var handler = new DeleteCourseCommandHandler(_contextMock.Object);
        var command = new DeleteCourseCommand(5);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("vẫn còn lớp học đang mở hoặc đang trong quá trình giảng dạy", ex.Message);
    }
}
