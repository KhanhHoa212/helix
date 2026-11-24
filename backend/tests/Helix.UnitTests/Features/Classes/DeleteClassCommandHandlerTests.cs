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
    private readonly Mock<IApplicationDbContext> _context = new();

    [Theory]
    [InlineData(ClassStatus.Upcoming)]
    [InlineData(ClassStatus.Archived)]
    public async Task Handle_WhenClassHasNeverBeenUsed_RemovesClass(ClassStatus status)
    {
        var targetClass = new Class
        {
            Id = 40,
            Name = "Unused class",
            Status = status,
            MentorId = 7,
            StartDate = new DateOnly(2026, 10, 1),
            EndDate = new DateOnly(2026, 12, 1),
            SchedulePattern = "T2 (18:00 - 19:30)",
            ScheduleSlots =
            [
                new ClassScheduleSlot(
                    DayOfWeek.Monday,
                    new TimeOnly(18, 0),
                    new TimeOnly(19, 30))
            ]
        };
        ConfigureContext(targetClass);

        var handler = new DeleteClassCommandHandler(_context.Object);

        var result = await handler.Handle(new DeleteClassCommand(targetClass.Id), CancellationToken.None);

        Assert.True(result);
        _context.Verify(item => item.Classes.Remove(targetClass), Times.Once);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenClassDoesNotExist_ThrowsNotFoundException()
    {
        ConfigureContext();
        var handler = new DeleteClassCommandHandler(_context.Object);

        await Assert.ThrowsAsync<NotFoundException>(
            () => handler.Handle(new DeleteClassCommand(999), CancellationToken.None));
    }

    [Theory]
    [InlineData(ClassStatus.InProgress)]
    [InlineData(ClassStatus.Completed)]
    public async Task Handle_WhenClassIsOperational_ThrowsConflictException(ClassStatus status)
    {
        var targetClass = new Class { Id = 40, Status = status };
        ConfigureContext(targetClass);
        var handler = new DeleteClassCommandHandler(_context.Object);

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(new DeleteClassCommand(targetClass.Id), CancellationToken.None));

        _context.Verify(item => item.Classes.Remove(It.IsAny<Class>()), Times.Never);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData("enrollment")]
    [InlineData("transfer")]
    [InlineData("session")]
    [InlineData("assignment")]
    [InlineData("material")]
    public async Task Handle_WhenClassHasOperationalHistory_ThrowsConflictException(string dependency)
    {
        var targetClass = new Class { Id = 40, Status = ClassStatus.Upcoming };
        ConfigureContext(
            targetClass,
            enrollments: dependency switch
            {
                "enrollment" => [new Enrollment { Id = 1, ClassId = targetClass.Id }],
                "transfer" => [new Enrollment { Id = 1, ClassId = 99, TransferredToClassId = targetClass.Id }],
                _ => []
            },
            sessions: dependency == "session"
                ? [new Session { Id = 1, ClassId = targetClass.Id }]
                : [],
            assignments: dependency == "assignment"
                ? [new Assignment { Id = 1, ClassId = targetClass.Id }]
                : [],
            materials: dependency == "material"
                ? [new Material { Id = 1, ClassId = targetClass.Id }]
                : []);
        var handler = new DeleteClassCommandHandler(_context.Object);

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(new DeleteClassCommand(targetClass.Id), CancellationToken.None));

        _context.Verify(item => item.Classes.Remove(It.IsAny<Class>()), Times.Never);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_ClassReferencedByImportBatch_ThrowsConflictAndDoesNotDelete()
    {
        var targetClass = new Class { Id = 40, Status = ClassStatus.Upcoming };
        ConfigureContext(
            targetClass,
            importBatches: [new ImportBatch { Id = 1, ClassId = targetClass.Id, Status = ImportBatchStatus.Rejected }]);
        var handler = new DeleteClassCommandHandler(_context.Object);

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(new DeleteClassCommand(targetClass.Id), CancellationToken.None));

        _context.Verify(item => item.Classes.Remove(It.IsAny<Class>()), Times.Never);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_ClassReferencedByAttendanceExport_ThrowsConflictAndDoesNotDelete()
    {
        var targetClass = new Class { Id = 40, Status = ClassStatus.Archived };
        ConfigureContext(
            targetClass,
            attendanceExports: [new AttendanceExport { Id = 1, ClassId = targetClass.Id }]);
        var handler = new DeleteClassCommandHandler(_context.Object);

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(new DeleteClassCommand(targetClass.Id), CancellationToken.None));

        _context.Verify(item => item.Classes.Remove(It.IsAny<Class>()), Times.Never);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private void ConfigureContext(
        Class? targetClass = null,
        IReadOnlyCollection<Enrollment>? enrollments = null,
        IReadOnlyCollection<Session>? sessions = null,
        IReadOnlyCollection<Assignment>? assignments = null,
        IReadOnlyCollection<Material>? materials = null,
        IReadOnlyCollection<ImportBatch>? importBatches = null,
        IReadOnlyCollection<AttendanceExport>? attendanceExports = null)
    {
        var classes = targetClass == null ? new List<Class>() : [targetClass];
        _context.SetupGet(item => item.Classes).Returns(classes.BuildMockDbSet().Object);
        _context.SetupGet(item => item.Enrollments)
            .Returns((enrollments ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.SetupGet(item => item.Sessions)
            .Returns((sessions ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.SetupGet(item => item.Assignments)
            .Returns((assignments ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.SetupGet(item => item.Materials)
            .Returns((materials ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.SetupGet(item => item.ImportBatches)
            .Returns((importBatches ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.SetupGet(item => item.AttendanceExports)
            .Returns((attendanceExports ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        AcademicTestData.ConfigureScheduleLock(_context);
    }
}
