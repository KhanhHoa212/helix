using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Commands.UpdateClass;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

using Program = Helix.Domain.Entities.Program;

public class UpdateClassCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WhenNewCapacityIsLessThanActiveEnrollments_ThrowsConflictException()
    {
        // Arrange (BR-09: Cannot decrease capacity below active students count)
        var course = new Course { Id = 1, Name = "Course 1", Program = new Program { Id = 1, Name = "Program" } };
        var activeEnrollments = new List<Enrollment>
        {
            new() { Id = 1, StudentId = 101, Status = EnrollmentStatus.Active },
            new() { Id = 2, StudentId = 102, Status = EnrollmentStatus.Active },
            new() { Id = 3, StudentId = 103, Status = EnrollmentStatus.Active },
        };

        var targetClass = new Class
        {
            Id = 5,
            CourseId = 1,
            Course = course,
            Name = "Class 5",
            Capacity = 30,
            Enrollments = activeEnrollments,
            Sessions = new List<Session>()
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);

        var handler = new UpdateClassCommandHandler(_contextMock.Object);
        // Attempt to shrink capacity to 2 when 3 students are enrolled!
        var command = new UpdateClassCommand(5, "Class 5", Capacity: 2, ClassStatus.Upcoming, null, null, null, null);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("BR-09", ex.Message);
    }

    [Fact]
    public async Task Handle_WithValidUpdate_UpdatesClassAndReturnsDto()
    {
        // Arrange
        var course = new Course { Id = 1, Name = "Course 1", Program = new Program { Id = 1, Name = "Program" } };
        var targetClass = new Class
        {
            Id = 5,
            CourseId = 1,
            Course = course,
            Name = "Old Name",
            Capacity = 20,
            Status = ClassStatus.Upcoming,
            Enrollments = new List<Enrollment>(),
            Sessions = new List<Session>()
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var handler = new UpdateClassCommandHandler(_contextMock.Object);
        var command = new UpdateClassCommand(
            5,
            "Updated Class Name",
            Capacity: 35,
            ClassStatus.InProgress,
            new DateOnly(2026, 9, 20),
            new DateOnly(2026, 12, 20),
            "Every Mon, Wed",
            null
        );

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal("Updated Class Name", result.Name);
        Assert.Equal(35, result.Capacity);
        Assert.Equal(ClassStatus.InProgress, result.Status);
        Assert.Equal(new DateOnly(2026, 9, 20), result.StartDate);

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
}
