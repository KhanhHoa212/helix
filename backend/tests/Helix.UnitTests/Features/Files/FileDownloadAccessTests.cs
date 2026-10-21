using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Queries.GetAssignmentAttachmentAccess;
using Helix.Application.Features.Submissions.Queries.GetSubmissionFileAccessUrl;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Files;

public class FileDownloadAccessTests
{
    [Theory]
    [InlineData(true, true, UserRole.Student)]
    [InlineData(true, false, UserRole.Student)]
    [InlineData(false, true, UserRole.Student)]
    [InlineData(false, false, UserRole.Student)]
    [InlineData(true, true, UserRole.Mentor)]
    [InlineData(true, false, UserRole.Mentor)]
    [InlineData(false, true, UserRole.Mentor)]
    [InlineData(false, false, UserRole.Mentor)]
    public async Task Handle_AuthorizedFileAction_UsesRequestedDisposition(bool submission, bool download, UserRole role)
    {
        var (context, user, storage) = Fixture(role, outsideScope: false);

        var result = submission
            ? await new GetSubmissionFileAccessUrlQueryHandler(context.Object, user.Object, storage.Object)
                .Handle(new(5, 7, download), default)
            : await new GetAssignmentAttachmentAccessQueryHandler(context.Object, user.Object, storage.Object)
                .Handle(new(10, 7, download), default);

        Assert.Equal(download ? "https://signed.invalid/download" : "https://signed.invalid/preview", result);
        storage.Verify(s => s.GetPresignedDownloadUrlAsync("private/answer.docx", "answer.docx",
            TimeSpan.FromMinutes(15), It.IsAny<CancellationToken>()), download ? Times.Once() : Times.Never());
        storage.Verify(s => s.GetPresignedUrlAsync("private/answer.docx",
            TimeSpan.FromMinutes(15), It.IsAny<CancellationToken>()), download ? Times.Never() : Times.Once());
    }

    [Theory]
    [InlineData(true, UserRole.Student)]
    [InlineData(false, UserRole.Student)]
    [InlineData(true, UserRole.Mentor)]
    [InlineData(false, UserRole.Mentor)]
    public async Task Handle_DownloadOutsideScope_DoesNotMintUrl(bool submission, UserRole role)
    {
        var (context, user, storage) = Fixture(role, outsideScope: true);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => submission
            ? new GetSubmissionFileAccessUrlQueryHandler(context.Object, user.Object, storage.Object).Handle(new(5, 7, true), default)
            : new GetAssignmentAttachmentAccessQueryHandler(context.Object, user.Object, storage.Object).Handle(new(10, 7, true), default));

        Assert.Empty(storage.Invocations);
    }

    private static (Mock<IApplicationDbContext>, Mock<ICurrentUserService>, Mock<IFileStorageService>) Fixture(UserRole role, bool outsideScope)
    {
        var actor = new User { Id = outsideScope ? 99 : role == UserRole.Mentor ? 2 : 3, Role = role, Status = UserStatus.Active };
        var assignment = new Assignment { Id = 10, Status = AssignmentStatus.Published,
            Class = new() { MentorId = 2, Enrollments = [new() { StudentId = 3, Status = EnrollmentStatus.Active }] } };
        var submitted = new Submission { Id = 5, StudentId = 3, Assignment = assignment };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(c => c.SubmissionFiles).Returns(MockDbSetFactory.Create(new List<SubmissionFile>
            { new() { Id = 7, SubmissionId = 5, Submission = submitted, FileName = "answer.docx", FileUrl = "private/answer.docx" } }).Object);
        context.SetupGet(c => c.AssignmentAttachments).Returns(MockDbSetFactory.Create(new List<AssignmentAttachment>
            { new() { Id = 7, AssignmentId = 10, Assignment = assignment, FileName = "answer.docx", FileUrl = "private/answer.docx" } }).Object);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns(actor.Id.ToString());
        var storage = new Mock<IFileStorageService>(MockBehavior.Strict);
        storage.Setup(s => s.GetPresignedDownloadUrlAsync("private/answer.docx", "answer.docx", TimeSpan.FromMinutes(15), It.IsAny<CancellationToken>()))
            .ReturnsAsync("https://signed.invalid/download");
        storage.Setup(s => s.GetPresignedUrlAsync("private/answer.docx", TimeSpan.FromMinutes(15), It.IsAny<CancellationToken>()))
            .ReturnsAsync("https://signed.invalid/preview");
        return (context, user, storage);
    }
}
