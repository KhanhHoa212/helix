using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassMessages.Queries.GetClassMessageInbox;
using Helix.Application.Features.ClassMessages.Queries.GetClassMessages;
using Helix.Application.Features.ClassMessages.Queries.GetClassMessageThreads;
using Helix.Application.Features.ClassMessages.Queries.GetClassMessageUnreadCount;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.ClassMessages;

public class ClassMessagesPaginationTests
{
    [Fact]
    public async Task GetMessages_CursorPagination_ReturnsLatestFirstThenOlderPagesInChronologicalOrder()
    {
        var (context, currentUser, storage) = CreateFixture(messageCount: 30);
        var handler = new GetClassMessagesQueryHandler(context.Object, currentUser.Object, storage.Object);

        // Page 1: latest 10 (IDs 21..30)
        var latest = await handler.Handle(new GetClassMessagesQuery(ClassId: 72, Limit: 10), CancellationToken.None);
        Assert.Equal(30, latest.TotalCount);
        Assert.True(latest.HasMore);
        Assert.Equal(10, latest.Items.Count);
        Assert.Equal(21, latest.Items[0].Id);
        Assert.Equal(30, latest.Items[^1].Id);
        Assert.Equal(21, latest.NextBeforeId);

        // Page 2: beforeId=21 -> IDs 11..20
        var older = await handler.Handle(
            new GetClassMessagesQuery(ClassId: 72, BeforeId: latest.NextBeforeId, Limit: 10),
            CancellationToken.None);
        Assert.True(older.HasMore);
        Assert.Equal(10, older.Items.Count);
        Assert.Equal(11, older.Items[0].Id);
        Assert.Equal(20, older.Items[^1].Id);
        Assert.Equal(11, older.NextBeforeId);

        // Page 3: beforeId=11 -> IDs 1..10, HasMore=false
        var oldest = await handler.Handle(
            new GetClassMessagesQuery(ClassId: 72, BeforeId: older.NextBeforeId, Limit: 10),
            CancellationToken.None);
        Assert.False(oldest.HasMore);
        Assert.Null(oldest.NextBeforeId);
        Assert.Equal(10, oldest.Items.Count);
        Assert.Equal(1, oldest.Items[0].Id);
        Assert.Equal(10, oldest.Items[^1].Id);
    }

    [Fact]
    public async Task GetMessages_SearchAndAttachmentsOnly_FilterCorrectlyAndDoNotMarkUnreadAsRead()
    {
        var (context, currentUser, storage) = CreateFixture(messageCount: 5, includeImageOnLast: true);
        var handler = new GetClassMessagesQueryHandler(context.Object, currentUser.Object, storage.Object);

        var searchResult = await handler.Handle(
            new GetClassMessagesQuery(ClassId: 72, Search: "Message #3"),
            CancellationToken.None);
        Assert.Single(searchResult.Items);
        Assert.Equal(3, searchResult.Items[0].Id);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);

        var filesOnly = await handler.Handle(
            new GetClassMessagesQuery(ClassId: 72, AttachmentsOnly: true),
            CancellationToken.None);
        var attMsg = Assert.Single(filesOnly.Items);
        Assert.Equal(5, attMsg.Id);
        Assert.Equal("https://cdn.test/img.png", Assert.Single(attMsg.Attachments).PreviewUrl);
    }

    [Fact]
    public async Task GetUnreadCount_CountsMentorMessagesWithoutMarkingThemRead()
    {
        var (context, currentUser, _) = CreateFixture(messageCount: 6);
        var unreadHandler = new GetClassMessageUnreadCountQueryHandler(context.Object, currentUser.Object);

        var result = await unreadHandler.Handle(new GetClassMessageUnreadCountQuery(72), CancellationToken.None);

        // Odd IDs (1,3,5) are from mentor (unread); even IDs (2,4,6) are from student.
        Assert.Equal(3, result.UnreadCount);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task GetInbox_StudentAndMentor_ReturnsPerClassUnreadAndLatestMessage()
    {
        var (context, currentUser, _) = CreateFixture(messageCount: 4);
        var inboxHandler = new GetClassMessageInboxQueryHandler(context.Object, currentUser.Object);

        // Student sees 2 unread mentor messages (IDs 1 and 3)
        var studentInbox = await inboxHandler.Handle(new GetClassMessageInboxQuery(), CancellationToken.None);
        Assert.Equal(2, studentInbox.TotalUnreadCount);
        var studentCls = Assert.Single(studentInbox.Classes);
        Assert.Equal(72, studentCls.ClassId);
        Assert.Equal("Mentor Hào", studentCls.MentorName);
        Assert.Equal(2, studentCls.UnreadCount);
        Assert.Equal("Message #4", studentCls.LastMessagePreview);

        // Switch actor to Mentor -> sees 2 unread student messages (IDs 2 and 4)
        currentUser.SetupGet(u => u.UserId).Returns("2");
        var mentorInbox = await inboxHandler.Handle(new GetClassMessageInboxQuery(), CancellationToken.None);
        Assert.Equal(2, mentorInbox.TotalUnreadCount);
        var mentorCls = Assert.Single(mentorInbox.Classes);
        Assert.Equal(72, mentorCls.ClassId);
        Assert.Equal(2, mentorCls.UnreadCount);
        Assert.Equal(10, mentorCls.LastStudentId);
    }

    [Fact]
    public async Task GetThreads_Mentor_AggregatesPerStudentCountsAndLatestWithoutLoadingAllRows()
    {
        var (context, currentUser, _) = CreateFixture(messageCount: 4, includeImageOnLast: true);
        currentUser.SetupGet(u => u.UserId).Returns("2");
        var handler = new GetClassMessageThreadsQueryHandler(context.Object, currentUser.Object);

        var threads = await handler.Handle(new GetClassMessageThreadsQuery(72), CancellationToken.None);

        var thread = Assert.Single(threads);
        Assert.Equal(10, thread.StudentId);
        Assert.Equal("Student One", thread.StudentName);
        Assert.Equal(4, thread.MessageCount);
        Assert.Equal(2, thread.UnreadCount);
        Assert.Equal("Message #4", thread.LastMessagePreview);
        Assert.True(thread.LastHasAttachments);
    }

    private static (Mock<IApplicationDbContext>, Mock<ICurrentUserService>, Mock<IFileStorageService>) CreateFixture(
        int messageCount,
        bool includeImageOnLast = false)
    {
        var student = new User { Id = 10, FullName = "Student One", Role = UserRole.Student, Status = UserStatus.Active };
        var mentor = new User { Id = 2, FullName = "Mentor Hào", Role = UserRole.Mentor, Status = UserStatus.Active };
        var course = new Course { Id = 5, Name = "English Foundation A1" };
        var cls = new Class { Id = 72, Name = "A1 _ Class 1", MentorId = mentor.Id, Mentor = mentor, CourseId = course.Id, Course = course };
        var enrollment = new Enrollment { Id = 1, ClassId = 72, StudentId = student.Id, Student = student, Status = EnrollmentStatus.Active };

        var baseTime = new DateTimeOffset(2026, 12, 8, 9, 0, 0, TimeSpan.Zero);
        var messages = new List<ClassMessage>();
        for (var i = 1; i <= messageCount; i++)
        {
            var fromMentor = i % 2 == 1;
            var msg = new ClassMessage
            {
                Id = i,
                ClassId = 72,
                StudentId = student.Id,
                Student = student,
                SenderId = fromMentor ? mentor.Id : student.Id,
                Sender = fromMentor ? mentor : student,
                Content = $"Message #{i}",
                CreatedAt = baseTime.AddMinutes(i),
                ReadAt = null
            };
            if (includeImageOnLast && i == messageCount)
            {
                msg.Attachments.Add(new ClassMessageAttachment
                {
                    Id = 900,
                    MessageId = i,
                    FileName = "homework.png",
                    FileUrl = "class-messages/homework.png",
                    ContentType = "image/png",
                    FileSize = 10240
                });
            }
            messages.Add(msg);
        }

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { student, mentor }).Object);
        context.SetupGet(c => c.Classes).Returns(MockDbSetFactory.Create(new List<Class> { cls }).Object);
        context.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(new List<Session>()).Object);
        context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment> { enrollment }).Object);
        context.SetupGet(c => c.ClassMessages).Returns(MockDbSetFactory.Create(messages).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns(student.Id.ToString());

        var storage = new Mock<IFileStorageService>();
        storage.Setup(s => s.GetPresignedUrlAsync("class-messages/homework.png", It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("https://cdn.test/img.png");

        return (context, currentUser, storage);
    }
}
