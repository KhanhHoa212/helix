using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.AddAssignmentAttachment;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class AddAssignmentAttachmentTests
{
    [Fact]
    public async Task Handle_WhenDatabaseSaveFails_RemovesUploadedFile()
    {
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, Name = "Class A", MentorId = mentor.Id };
        var assignment = new Assignment
        {
            Id = 20,
            ClassId = classEntity.Id,
            Class = classEntity,
            Title = "Essay",
            Status = AssignmentStatus.Draft
        };
        var attachments = new List<AssignmentAttachment>();
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        context.SetupGet(item => item.AssignmentAttachments).Returns(MockDbSetFactory.Create(attachments).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateException("save failed"));
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());
        var storage = new Mock<IFileStorageService>();
        storage.Setup(service => service.UploadFileAsync(
                It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync("assignments/instructions.pdf");
        var handler = new AddAssignmentAttachmentCommandHandler(
            context.Object, currentUser.Object, storage.Object);

        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new AddAssignmentAttachmentCommand(
                assignment.Id, "instructions.pdf", "application/pdf", 1, new MemoryStream([1])),
            CancellationToken.None));

        Assert.IsType<DbUpdateException>(exception);
        storage.Verify(service => service.DeleteFileAsync(
            "assignments/instructions.pdf", CancellationToken.None), Times.Once);
    }
}
