using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Commands.DeleteClass;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class DeleteClassCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WhenClassExistsAndNoActiveEnrollments_SetsStatusArchivedAndReturnsTrue()
    {
        // Arrange
        var targetClass = new Class
        {
            Id = 40,
            Name = "Class to Archive",
            Status = ClassStatus.Upcoming
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        var enrollmentsMock = new List<Enrollment>().BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Enrollments).Returns(enrollmentsMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var handler = new DeleteClassCommandHandler(_contextMock.Object);
        var command = new DeleteClassCommand(40);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.True(result);
        Assert.Equal(ClassStatus.Archived, targetClass.Status);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenClassDoesNotExist_ThrowsNotFoundException()
    {
        // Arrange
        var classesMock = new List<Class>().BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);

        var handler = new DeleteClassCommandHandler(_contextMock.Object);
        var command = new DeleteClassCommand(999);

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenActiveStudentsExist_ThrowsConflictException()
    {
        // Arrange
        var targetClass = new Class { Id = 40, Status = ClassStatus.Upcoming };
        var activeEnrollment = new Enrollment { Id = 400, ClassId = 40, Status = EnrollmentStatus.Active };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        var enrollmentsMock = new List<Enrollment> { activeEnrollment }.BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Enrollments).Returns(enrollmentsMock.Object);

        var handler = new DeleteClassCommandHandler(_contextMock.Object);
        var command = new DeleteClassCommand(40);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("học viên đang theo học", ex.Message);
    }
}
