using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.Commands.UpdateSessionTeachingDetails;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Sessions;

public class UpdateSessionTeachingDetailsCommandHandlerTests
{
    [Fact]
    public async Task MeetingLinkChanged_NotifiesOnlyActiveClassStudentsAfterSave()
    {
        var f = CreateFixture(2, 2);
        f.Context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment>
        {
            new() { ClassId = 10, StudentId = 90, Status = EnrollmentStatus.Active },
            new() { ClassId = 10, StudentId = 91, Status = EnrollmentStatus.Dropped },
            new() { ClassId = 11, StudentId = 92, Status = EnrollmentStatus.Active }
        }).Object);
        await f.Handler.Handle(new(1, "https://meet.example.com/new", null, null, Version), default);
        f.Publisher.Verify(p => p.EnqueueMany(It.Is<IEnumerable<long>>(ids => ids.SequenceEqual(new long[] { 90 })),
            NotificationType.SessionChanged, It.IsAny<string>(), It.IsAny<string>(), "/student/classes/10/sessions/1"), Times.Once);
        f.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task NotesOnlyEdit_DoesNotNotifyStudentsAboutMeetingLink()
    {
        var f = CreateFixture(2, 2);
        await f.Handler.Handle(new(1, null, null, "New note", Version), default);
        f.Publisher.Verify(p => p.EnqueueMany(It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationType>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()), Times.Never);
    }

    private static readonly DateTimeOffset Version = new(2026, 9, 12, 0, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Validate_WhenTitleExceeds255Chars_IsInvalid()
    {
        var validator = new UpdateSessionTeachingDetailsCommandValidator();
        var command = new UpdateSessionTeachingDetailsCommand(
            1, "https://meet.example.com/room", "https://example.com/video", "Notes", Version,
            new string('a', 256));

        var result = validator.Validate(command);

        Assert.False(result.IsValid);
    }

    [Fact]
    public async Task Handle_AssignedMentor_UpdatesTitleAndDetails()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2);
        var command = new UpdateSessionTeachingDetailsCommand(
            1, "https://meet.example.com/room", "https://example.com/video", "Notes", Version, "Unit 1: Introduction");

        var result = await fixture.Handler.Handle(command, CancellationToken.None);

        Assert.Equal("Unit 1: Introduction", result.Title);
        Assert.Equal("https://meet.example.com/room", result.MeetingLink);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhitespaceTitle_NormalizesToNull()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2);
        var command = new UpdateSessionTeachingDetailsCommand(
            1, null, null, null, Version, "   ");

        var result = await fixture.Handler.Handle(command, CancellationToken.None);

        Assert.Null(result.Title);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_StaleExpectedUpdatedAt_ThrowsConflict()
    {
        var fixture = CreateFixture(mentorId: 2, actorId: 2);
        var command = new UpdateSessionTeachingDetailsCommand(
            1, null, null, null, Version.AddMinutes(-5), "Title");

        var exception = await Record.ExceptionAsync(() => fixture.Handler.Handle(command, CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_UnassignedMentor_ThrowsForbidden()
    {
        var fixture = CreateFixture(mentorId: 9, actorId: 2);
        var command = new UpdateSessionTeachingDetailsCommand(
            1, null, null, null, Version, "Title");

        var exception = await Record.ExceptionAsync(() => fixture.Handler.Handle(command, CancellationToken.None));

        Assert.IsType<ForbiddenAccessException>(exception);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private static Fixture CreateFixture(long mentorId, long actorId)
    {
        var actor = new User { Id = actorId, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, Name = "Class A", MentorId = mentorId };
        var mentor = new User { Id = mentorId, FullName = "Mentor User", Role = UserRole.Mentor, Status = UserStatus.Active };
        var session = new Session
        {
            Id = 1,
            ClassId = classEntity.Id,
            Class = classEntity,
            MentorId = mentorId,
            Mentor = mentor,
            Status = SessionStatus.Upcoming,
            SessionDate = new DateOnly(2026, 9, 20),
            StartTime = new TimeOnly(9, 0),
            EndTime = new TimeOnly(11, 0),
            UpdatedAt = Version
        };

        var users = mentorId == actorId ? new List<User> { actor } : new List<User> { actor, mentor };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(users).Object);
        context.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { session }).Object);
        context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment>()).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns(actorId.ToString());

        var publisher = new Mock<IAppNotificationPublisher>();
        return new Fixture(context, new UpdateSessionTeachingDetailsCommandHandler(context.Object, currentUser.Object, publisher.Object), publisher);
    }

    private sealed record Fixture(Mock<IApplicationDbContext> Context, UpdateSessionTeachingDetailsCommandHandler Handler, Mock<IAppNotificationPublisher> Publisher);
}
