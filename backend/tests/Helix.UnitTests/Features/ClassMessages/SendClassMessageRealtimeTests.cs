using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassMessages.Commands.SendClassMessage;
using Helix.Application.Features.ClassMessages.DTOs;
using Helix.Application.Features.Files;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.ClassMessages;

public class SendClassMessageRealtimeTests
{
    private const long StudentId = 10;
    private const long MentorId = 2;
    private const long ClassId = 72;

    [Fact]
    public async Task StudentMessage_IsPushedToMentorChatAndSenderTabs_NotToTheBell()
    {
        var (context, currentUser, storage) = CreateFixture(actorId: StudentId);
        var realtime = new Mock<IClassMessageRealtimeService>();
        var handler = CreateHandler(context, currentUser, storage, realtime.Object);

        var result = await handler.Handle(
            new SendClassMessageCommand(ClassId, null, null, "Hello teacher", Array.Empty<ClassMessageUpload>()),
            CancellationToken.None);

        Assert.True(result.IsMine);
        realtime.Verify(r => r.PushClassMessageAsync(
            MentorId,
            It.Is<ClassMessageRealtimeDto>(p =>
                !p.Message.IsMine &&
                p.Message.Content == "Hello teacher" &&
                p.ClassName == "A1 _ Class 1" &&
                p.LinkUrl == $"/mentor/classes/{ClassId}?view=messages&studentId={StudentId}"),
            It.IsAny<CancellationToken>()), Times.Once);
        realtime.Verify(r => r.PushClassMessageAsync(
            StudentId,
            It.Is<ClassMessageRealtimeDto>(p => p.Message.IsMine),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task MentorReply_IsPushedToStudentWithStudentLink()
    {
        var (context, currentUser, storage) = CreateFixture(actorId: MentorId);
        var realtime = new Mock<IClassMessageRealtimeService>();
        var handler = CreateHandler(context, currentUser, storage, realtime.Object);

        await handler.Handle(
            new SendClassMessageCommand(ClassId, StudentId, null, "Reply", Array.Empty<ClassMessageUpload>()),
            CancellationToken.None);

        realtime.Verify(r => r.PushClassMessageAsync(
            StudentId,
            It.Is<ClassMessageRealtimeDto>(p =>
                !p.Message.IsMine && p.LinkUrl == $"/student/classes/{ClassId}?view=messages"),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task PushFailure_DoesNotFailTheSavedMessage()
    {
        var (context, currentUser, storage) = CreateFixture(actorId: StudentId);
        var realtime = new Mock<IClassMessageRealtimeService>();
        realtime
            .Setup(r => r.PushClassMessageAsync(It.IsAny<long>(), It.IsAny<ClassMessageRealtimeDto>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("hub down"));
        var handler = CreateHandler(context, currentUser, storage, realtime.Object);

        var result = await handler.Handle(
            new SendClassMessageCommand(ClassId, null, null, "Still saved", Array.Empty<ClassMessageUpload>()),
            CancellationToken.None);

        Assert.Equal("Still saved", result.Content);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    private static SendClassMessageCommandHandler CreateHandler(
        Mock<IApplicationDbContext> context,
        Mock<ICurrentUserService> currentUser,
        Mock<IFileStorageService> storage,
        IClassMessageRealtimeService realtime) =>
        new(context.Object, currentUser.Object, storage.Object,
            NullLogger<SendClassMessageCommandHandler>.Instance, realtime);

    private static (Mock<IApplicationDbContext>, Mock<ICurrentUserService>, Mock<IFileStorageService>) CreateFixture(long actorId)
    {
        var student = new User { Id = StudentId, FullName = "Student One", Role = UserRole.Student, Status = UserStatus.Active };
        var mentor = new User { Id = MentorId, FullName = "Mentor Hào", Role = UserRole.Mentor, Status = UserStatus.Active };
        var course = new Course { Id = 5, Name = "English Foundation A1" };
        var cls = new Class { Id = ClassId, Name = "A1 _ Class 1", MentorId = mentor.Id, Mentor = mentor, CourseId = course.Id, Course = course };
        var enrollment = new Enrollment { Id = 1, ClassId = ClassId, StudentId = student.Id, Student = student, Status = EnrollmentStatus.Active };

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { student, mentor }).Object);
        context.SetupGet(c => c.Classes).Returns(MockDbSetFactory.Create(new List<Class> { cls }).Object);
        context.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(new List<Session>()).Object);
        context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment> { enrollment }).Object);
        context.SetupGet(c => c.ClassMessages).Returns(MockDbSetFactory.Create(new List<ClassMessage>()).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns(actorId.ToString());

        return (context, currentUser, new Mock<IFileStorageService>());
    }
}
