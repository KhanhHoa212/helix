using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Queries.GetAssignmentAttachmentAccess;
using Helix.Application.Features.Assignments.Queries.GetAssignmentAttachments;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class AssignmentReadAccessTests
{
    [Theory]
    [InlineData(UserRole.Coordinator, AssignmentStatus.Draft, false, true)]
    [InlineData(UserRole.Admin, AssignmentStatus.Draft, false, true)]
    [InlineData(UserRole.Student, AssignmentStatus.Draft, true, false)]
    [InlineData(UserRole.Student, AssignmentStatus.Published, true, true)]
    [InlineData(UserRole.Student, AssignmentStatus.Published, false, false)]
    [InlineData(UserRole.Mentor, AssignmentStatus.Published, false, false)]
    [InlineData(UserRole.HopeSchoolRepresentative, AssignmentStatus.Published, false, false)]
    public async Task ReadAttachments_EnforcesActorScopeAndSignsOnlyAuthorizedFiles(
        UserRole role, AssignmentStatus status, bool enrolled, bool allowed)
    {
        var (context, current, storage) = CreateContext(role, status, enrolled);
        var list = new GetAssignmentAttachmentsQueryHandler(context.Object, current.Object);
        var access = new GetAssignmentAttachmentAccessQueryHandler(context.Object, current.Object, storage.Object);

        if (allowed)
        {
            var files = await list.Handle(new(10), default);
            Assert.Equal("worksheet.pdf", Assert.Single(files).FileName);
            Assert.Equal("https://files.example.test/signed", await access.Handle(new(10, 20), default));
            storage.Verify(s => s.GetPresignedUrlAsync("private/worksheet.pdf", TimeSpan.FromMinutes(15), It.IsAny<CancellationToken>()), Times.Once);
        }
        else
        {
            await Assert.ThrowsAsync<ForbiddenAccessException>(() => list.Handle(new(10), default));
            await Assert.ThrowsAsync<ForbiddenAccessException>(() => access.Handle(new(10, 20), default));
            storage.Verify(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()), Times.Never);
        }
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ReadAttachment_WithMismatchedAssignmentId_DoesNotSignAnotherAssignmentsFile()
    {
        var (context, current, storage) = CreateContext(UserRole.Coordinator, AssignmentStatus.Draft, false);
        var handler = new GetAssignmentAttachmentAccessQueryHandler(context.Object, current.Object, storage.Object);

        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(new(11, 20), default));

        storage.Verify(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    private static (Mock<IApplicationDbContext>, Mock<ICurrentUserService>, Mock<IFileStorageService>) CreateContext(UserRole role, AssignmentStatus status, bool enrolled)
    {
        var actor = new User { Id = 99, Role = role, Status = UserStatus.Active };
        var group = new Class { Id = 1, MentorId = 2 };
        if (enrolled) group.Enrollments.Add(new Enrollment { StudentId = 99, Status = EnrollmentStatus.Active });
        var assignment = new Assignment { Id = 10, ClassId = 1, Class = group, Status = status };
        var file = new AssignmentAttachment { Id = 20, AssignmentId = 10, Assignment = assignment, FileName = "worksheet.pdf", FileUrl = "private/worksheet.pdf" };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create<User>([actor]).Object);
        context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create<Assignment>([assignment]).Object);
        context.SetupGet(c => c.AssignmentAttachments).Returns(MockDbSetFactory.Create<AssignmentAttachment>([file]).Object);
        var current = new Mock<ICurrentUserService>();
        current.SetupGet(c => c.IsAuthenticated).Returns(true);
        current.SetupGet(c => c.UserId).Returns("99");
        var storage = new Mock<IFileStorageService>();
        storage.Setup(s => s.GetPresignedUrlAsync(It.IsAny<string>(), It.IsAny<TimeSpan?>(), It.IsAny<CancellationToken>())).ReturnsAsync("https://files.example.test/signed");
        return (context, current, storage);
    }
}
