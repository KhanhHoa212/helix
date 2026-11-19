using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Classes.Commands.AssignMentor;
using Helix.Application.Features.Notifications.DTOs;
using Helix.Domain.Enums;
using Moq;

namespace Helix.UnitTests.Features.AcademicCore;

[Trait("Report", "UT-ACAD-09")]
public class AssignMentorCoreTests
{
    private static AssignMentorToClassCommandHandler Handler(AcademicCoreFixture f) => new(f.Db.Object, f.Publisher, f.Clock);

    [Fact]
    public async Task Assign_WithActiveMentor_AssignsAndNotifiesMentor()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        var mentor = f.AddMentor();
        var result = await Handler(f).Handle(new(target.Id, mentor.Id), default);
        Assert.Equal(mentor.Id, target.MentorId);
        Assert.Equal(mentor.Id, result.MentorId);
        var notification = Assert.Single(f.Notifications);
        Assert.Equal(mentor.Id, notification.UserId);
        Assert.Equal(NotificationType.MentorAssigned, notification.Type);
        Assert.Equal("/mentor/classes/3", notification.LinkUrl);
        f.SavedOnce();
        f.Realtime.Verify(r => r.PushNotificationAsync(mentor.Id, It.Is<NotificationDto>(n => n.LinkUrl == notification.LinkUrl),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Reassign_BeforeDelivery_UpdatesUpcomingSessionsAndPreservesCancelledSession()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        target.MentorId = 4;
        f.AddMentor();
        var upcoming = f.AddSession(target, new(2026, 10, 7));
        var cancelled = f.AddSession(target, new(2026, 10, 5), SessionStatus.Cancelled);
        var result = await Handler(f).Handle(new(target.Id, 9), default);
        Assert.Equal(9, target.MentorId);
        Assert.Equal(9, result.MentorId);
        Assert.Equal(9, upcoming.MentorId);
        Assert.Equal(4, cancelled.MentorId);
        Assert.Equal(SessionStatus.Cancelled, cancelled.Status);
        f.SavedOnce();
    }

    [Fact]
    public async Task Assign_WhenMentorInactive_RejectsWithoutSaving()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        f.AddMentor(status: UserStatus.Inactive);
        await Assert.ThrowsAsync<ConflictException>(() => Handler(f).Handle(new(target.Id, 9), default));
        Assert.Null(target.MentorId);
        Assert.Empty(f.Notifications);
        f.NotSaved();
    }

    [Fact]
    public async Task Assign_WhenUserIsStudent_RejectsWrongRole()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        f.AddMentor(role: UserRole.Student);
        await Assert.ThrowsAsync<ConflictException>(() => Handler(f).Handle(new(target.Id, 9), default));
        Assert.Null(target.MentorId);
        f.NotSaved();
    }

    [Fact]
    public async Task Assign_WhenMentorMissing_ReturnsNotFound()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        await Assert.ThrowsAsync<NotFoundException>(() => Handler(f).Handle(new(target.Id, 9), default));
        Assert.Null(target.MentorId);
        f.NotSaved();
    }

    [Fact]
    public async Task Reassign_AtFirstSessionStart_RejectsAndPreservesMentor()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        target.MentorId = 4;
        f.AddMentor();
        var session = f.AddSession(target, new(2026, 10, 6));
        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(f).Handle(new(target.Id, 9), default));
        Assert.Contains("delivery has already started", error.Message);
        Assert.Equal(4, target.MentorId);
        Assert.Equal(4, session.MentorId);
        f.NotSaved();
    }

    [Fact]
    public async Task Assign_WhenClassArchived_RejectsWithoutSaving()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        target.Status = ClassStatus.Archived;
        f.AddMentor();
        await Assert.ThrowsAsync<ConflictException>(() => Handler(f).Handle(new(target.Id, 9), default));
        Assert.Null(target.MentorId);
        f.NotSaved();
    }

    [Fact]
    public async Task Assign_WhenMentorHasConflictingClass_RejectsWithoutSaving()
    {
        var f = new AcademicCoreFixture();
        var target = f.AddClass();
        f.AddMentor();
        f.AddOtherClass();
        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(f).Handle(new(target.Id, 9), default));
        Assert.Contains("overlapping recurring schedule", error.Message);
        Assert.Null(target.MentorId);
        f.NotSaved();
    }
}
