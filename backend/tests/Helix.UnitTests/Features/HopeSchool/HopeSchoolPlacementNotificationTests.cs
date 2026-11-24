using Helix.Application;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Commands.UpdateClass;
using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Features.Enrollments.Commands.DropStudent;
using Helix.Application.Features.Enrollments.Commands.TransferStudent;
using Helix.Application.Features.HopeSchool.Notifications;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using MediatR.Pipeline;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.HopeSchool;

/// <summary>Hope School representatives hear about transfers, drops and completed classes of their students.</summary>
public class HopeSchoolPlacementNotificationTests
{
    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<IAppNotificationPublisher> _publisher = new();

    // Reps 10 (active) and 11 (inactive); student 101 is an accepted Hope student, 200 is not.
    private void Arrange()
    {
        _context.Setup(c => c.Users).Returns(new List<User>
        {
            new() { Id = 10, FullName = "Rep", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active },
            new() { Id = 11, FullName = "Old Rep", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Inactive },
            new() { Id = 101, FullName = "Hope Student", Role = UserRole.Student, Status = UserStatus.Active },
            new() { Id = 200, FullName = "Other Student", Role = UserRole.Student, Status = UserStatus.Pending },
        }.BuildMockDbSet().Object);

        var batch = new ImportBatch { Id = 1, Status = ImportBatchStatus.Approved, CreatedAt = DateTimeOffset.UtcNow };
        _context.Setup(c => c.ImportBatchRows).Returns(new List<ImportBatchRow>
        {
            new() { Id = 1, ImportBatchId = 1, ImportBatch = batch, CreatedUserId = 101, ReviewStatus = ImportRowReviewStatus.Accepted },
        }.BuildMockDbSet().Object);

        _context.Setup(c => c.Classes).Returns(new List<Class>
        {
            new() { Id = 25, Name = "ENG-A", Status = ClassStatus.InProgress },
            new() { Id = 26, Name = "ENG-B", Status = ClassStatus.Upcoming },
        }.BuildMockDbSet().Object);
        _context.Setup(c => c.Enrollments).Returns(new List<Enrollment>
        {
            new() { Id = 1, StudentId = 101, ClassId = 25, Status = EnrollmentStatus.Active },
            new() { Id = 2, StudentId = 200, ClassId = 26, Status = EnrollmentStatus.Active },
        }.BuildMockDbSet().Object);
    }

    private HopeSchoolPlacementNotifier Notifier() =>
        new(_context.Object, _publisher.Object, NullLogger<HopeSchoolPlacementNotifier>.Instance);

    [Fact]
    public void ApplicationServices_RegisterPlacementProcessorsOnce()
    {
        var services = new ServiceCollection();
        services.AddApplicationServices();

        Assert.Single(services, d => d.ServiceType == typeof(IRequestPostProcessor<TransferStudentCommand, Unit>)
            && d.ImplementationType == typeof(TransferNotificationPostProcessor));
        Assert.Single(services, d => d.ServiceType == typeof(IRequestPostProcessor<DropStudentCommand, Unit>)
            && d.ImplementationType == typeof(DropNotificationPostProcessor));
        Assert.Single(services, d => d.ServiceType == typeof(IRequestPreProcessor<UpdateClassCommand>)
            && d.ImplementationType == typeof(ClassStatusBeforeUpdatePreProcessor));
        Assert.Single(services, d => d.ServiceType == typeof(IRequestPostProcessor<UpdateClassCommand, ClassDto>)
            && d.ImplementationType == typeof(ClassCompletedNotificationPostProcessor));
        // The pipeline steps that actually run processors must be present exactly once.
        Assert.Single(services, d => d.ImplementationType == typeof(RequestPostProcessorBehavior<,>));
        Assert.Single(services, d => d.ImplementationType == typeof(RequestPreProcessorBehavior<,>));
    }

    [Fact]
    public async Task Transfer_OfHopeStudent_NotifiesEveryActiveRepresentative()
    {
        Arrange();
        var processor = new TransferNotificationPostProcessor(_context.Object, Notifier());

        await processor.Process(new TransferStudentCommand(101, 26, 25), Unit.Value, CancellationToken.None);

        _publisher.Verify(p => p.EnqueueMany(
            It.Is<IEnumerable<long>>(ids => ids.SequenceEqual(new long[] { 10 })),
            NotificationType.Enrollment,
            It.IsAny<string>(),
            It.Is<string>(c => c.Contains("Hope Student") && c.Contains("ENG-B") && c.Contains("ENG-A")),
            "/hope-school-rep/students?status=Moved"), Times.Once);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        _publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Transfer_OfNonHopeStudent_NotifiesNobody()
    {
        Arrange();
        var processor = new TransferNotificationPostProcessor(_context.Object, Notifier());

        await processor.Process(new TransferStudentCommand(200, 26, 25), Unit.Value, CancellationToken.None);

        _publisher.Verify(p => p.EnqueueMany(It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationType>(),
            It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string?>()), Times.Never);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Drop_OfHopeStudent_NotifiesEveryActiveRepresentative()
    {
        Arrange();
        var processor = new DropNotificationPostProcessor(_context.Object, Notifier());

        await processor.Process(new DropStudentCommand(101, 25), Unit.Value, CancellationToken.None);

        _publisher.Verify(p => p.EnqueueMany(
            It.Is<IEnumerable<long>>(ids => ids.SequenceEqual(new long[] { 10 })),
            NotificationType.Enrollment,
            "Học viên Hope bị rút khỏi lớp",
            "Hope Student đã bị rút khỏi lớp ENG-A.",
            "/hope-school-rep/students?status=Moved"), Times.Once);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        _publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Drop_OfNonHopeStudent_NotifiesNobody()
    {
        Arrange();
        var processor = new DropNotificationPostProcessor(_context.Object, Notifier());

        await processor.Process(new DropStudentCommand(200, 26), Unit.Value, CancellationToken.None);

        _publisher.Verify(p => p.EnqueueMany(It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationType>(),
            It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string?>()), Times.Never);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Drop_NotificationFailure_IsSwallowed_SoTheDropStillSucceeds()
    {
        Arrange();
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new InvalidOperationException("db down"));
        var processor = new DropNotificationPostProcessor(_context.Object, Notifier());

        var exception = await Record.ExceptionAsync(() =>
            processor.Process(new DropStudentCommand(101, 25), Unit.Value, CancellationToken.None));

        Assert.Null(exception);
    }

    [Theory]
    [InlineData(ClassStatus.InProgress, true)]   // real change to Completed
    [InlineData(ClassStatus.Completed, false)]   // editing an already completed class
    public async Task ClassMarkedCompleted_NotifiesOnlyOnRealChange(ClassStatus previous, bool expectNotification)
    {
        Arrange();
        var before = new ClassStatusBeforeUpdate { Status = previous };
        var processor = new ClassCompletedNotificationPostProcessor(_context.Object, before, Notifier());
        var command = new UpdateClassCommand(25, "ENG-A", 30, ClassStatus.Completed, null, null, null, null);

        await processor.Process(command, null!, CancellationToken.None);

        _publisher.Verify(p => p.EnqueueMany(
            It.Is<IEnumerable<long>>(ids => ids.SequenceEqual(new long[] { 10 })),
            NotificationType.Enrollment,
            It.IsAny<string>(),
            It.Is<string>(c => c.Contains("ENG-A") && c.Contains("1 học viên")),
            "/hope-school-rep/classes/25"), expectNotification ? Times.Once() : Times.Never());
    }

    [Fact]
    public async Task ClassStatusPreProcessor_RemembersStatusBeforeUpdate()
    {
        Arrange();
        var before = new ClassStatusBeforeUpdate();
        var pre = new ClassStatusBeforeUpdatePreProcessor(_context.Object, before);

        await pre.Process(new UpdateClassCommand(25, "ENG-A", 30, ClassStatus.Completed, null, null, null, null), CancellationToken.None);

        Assert.Equal(ClassStatus.InProgress, before.Status);
    }

    [Fact]
    public async Task NotificationFailure_IsSwallowed_SoTheTransferStillSucceeds()
    {
        Arrange();
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new InvalidOperationException("db down"));
        var processor = new TransferNotificationPostProcessor(_context.Object, Notifier());

        var exception = await Record.ExceptionAsync(() =>
            processor.Process(new TransferStudentCommand(101, 26, 25), Unit.Value, CancellationToken.None));

        Assert.Null(exception);
    }
}
