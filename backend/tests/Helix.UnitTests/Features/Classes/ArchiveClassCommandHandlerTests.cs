using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Commands.ArchiveClass;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class ArchiveClassCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _context = new();

    [Fact]
    public async Task Handle_WhenClassHasNoActiveEnrollment_ArchivesClass()
    {
        var targetClass = new Class { Id = 40, Status = ClassStatus.Completed };
        ConfigureContext(targetClass, [new Enrollment
        {
            Id = 1,
            ClassId = targetClass.Id,
            Status = EnrollmentStatus.Dropped
        }]);
        var handler = new ArchiveClassCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        var result = await handler.Handle(new ArchiveClassCommand(targetClass.Id), CancellationToken.None);

        Assert.True(result);
        Assert.Equal(ClassStatus.Archived, targetClass.Status);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenClassHasActiveEnrollment_ThrowsConflictException()
    {
        var targetClass = new Class { Id = 40, Status = ClassStatus.InProgress };
        ConfigureContext(targetClass, [new Enrollment
        {
            Id = 1,
            ClassId = targetClass.Id,
            Status = EnrollmentStatus.Active
        }]);
        var handler = new ArchiveClassCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(new ArchiveClassCommand(targetClass.Id), CancellationToken.None));

        Assert.Equal(ClassStatus.InProgress, targetClass.Status);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenClassIsAlreadyArchived_ReturnsWithoutSaving()
    {
        var targetClass = new Class { Id = 40, Status = ClassStatus.Archived };
        ConfigureContext(targetClass);
        var handler = new ArchiveClassCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        var result = await handler.Handle(new ArchiveClassCommand(targetClass.Id), CancellationToken.None);

        Assert.True(result);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenClassDoesNotExist_ThrowsNotFoundException()
    {
        ConfigureContext();
        var handler = new ArchiveClassCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        await Assert.ThrowsAsync<NotFoundException>(
            () => handler.Handle(new ArchiveClassCommand(999), CancellationToken.None));
    }

    private void ConfigureContext(
        Class? targetClass = null,
        IReadOnlyCollection<Enrollment>? enrollments = null)
    {
        var classes = targetClass == null ? new List<Class>() : [targetClass];
        _context.SetupGet(item => item.Classes).Returns(classes.BuildMockDbSet().Object);
        _context.SetupGet(item => item.Enrollments)
            .Returns((enrollments ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.SetupGet(item => item.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        _context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
    }
}
