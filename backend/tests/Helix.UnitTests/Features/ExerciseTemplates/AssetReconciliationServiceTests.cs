using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Infrastructure.Services;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.ExerciseTemplates;

public class AssetReconciliationServiceTests
{
    [Fact]
    public async Task ReconcilePendingOrFailedLogsAsync_ActiveTargetKey_DoesNotDeleteAndMarksResolvedActive()
    {
        var activeKey = "uploads/assignments/exercise1.docx";
        var oldLog = new AssetOperationLog
        {
            Id = 1,
            OperationType = "copy",
            TargetKey = activeKey,
            Status = "pending",
            CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-30),
            UpdatedAt = DateTimeOffset.UtcNow.AddMinutes(-30)
        };

        var exercise = new AssignmentExercise
        {
            Id = 10,
            AssignmentId = 100,
            SourceKey = activeKey,
            SourceName = "exercise1.docx",
            Status = "ready"
        };

        var logs = new List<AssetOperationLog> { oldLog };
        var exercises = new List<AssignmentExercise> { exercise };
        var templates = new List<ExerciseTemplate>();
        var attachments = new List<AssignmentAttachment>();
        var materials = new List<Material>();
        var submissionFiles = new List<SubmissionFile>();

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Questions).Returns(MockDbSetFactory.Create(new List<Question>()).Object);
        context.SetupGet(c => c.AssetOperationLogs).Returns(MockDbSetFactory.Create(logs).Object);
        context.SetupGet(c => c.AssignmentExercises).Returns(MockDbSetFactory.Create(exercises).Object);
        context.SetupGet(c => c.ExerciseTemplates).Returns(MockDbSetFactory.Create(templates).Object);
        context.SetupGet(c => c.AssignmentAttachments).Returns(MockDbSetFactory.Create(attachments).Object);
        context.SetupGet(c => c.Materials).Returns(MockDbSetFactory.Create(materials).Object);
        context.SetupGet(c => c.SubmissionFiles).Returns(MockDbSetFactory.Create(submissionFiles).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        context.Setup(c => c.IsExerciseAssetInUseAsync(activeKey, It.IsAny<CancellationToken>())).ReturnsAsync(true);

        var storage = new Mock<IFileStorageService>();

        var service = new AssetReconciliationService(
            context.Object,
            storage.Object,
            NullLogger<AssetReconciliationService>.Instance);

        await service.ReconcilePendingOrFailedLogsAsync(CancellationToken.None);

        Assert.Equal("resolved_active", oldLog.Status);
        // Verify storage DeleteFileAsync was NEVER called
        storage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(true, "failed", "cleaned")]
    [InlineData(false, "failed", "failed")]
    [InlineData(true, "pending", "needs_review")]
    public async Task ReconcilePendingOrFailedLogsAsync_UnusedTargetKey_RequiresConfirmedDeletion(bool deleted, string initialStatus, string expectedStatus)
    {
        var orphanKey = "uploads/assignments/orphan.docx";
        var oldLog = new AssetOperationLog
        {
            Id = 2,
            OperationType = "copy",
            TargetKey = orphanKey,
            Status = initialStatus,
            CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-30),
            UpdatedAt = DateTimeOffset.UtcNow.AddMinutes(-30)
        };

        var logs = new List<AssetOperationLog> { oldLog };
        var exercises = new List<AssignmentExercise>();
        var templates = new List<ExerciseTemplate>();
        var attachments = new List<AssignmentAttachment>();
        var materials = new List<Material>();
        var submissionFiles = new List<SubmissionFile>();

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Questions).Returns(MockDbSetFactory.Create(new List<Question>()).Object);
        context.SetupGet(c => c.AssetOperationLogs).Returns(MockDbSetFactory.Create(logs).Object);
        context.SetupGet(c => c.AssignmentExercises).Returns(MockDbSetFactory.Create(exercises).Object);
        context.SetupGet(c => c.ExerciseTemplates).Returns(MockDbSetFactory.Create(templates).Object);
        context.SetupGet(c => c.AssignmentAttachments).Returns(MockDbSetFactory.Create(attachments).Object);
        context.SetupGet(c => c.Materials).Returns(MockDbSetFactory.Create(materials).Object);
        context.SetupGet(c => c.SubmissionFiles).Returns(MockDbSetFactory.Create(submissionFiles).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var storage = new Mock<IFileStorageService>();
        storage.Setup(s => s.DeleteFileAsync(orphanKey, It.IsAny<CancellationToken>())).ReturnsAsync(deleted);

        var service = new AssetReconciliationService(
            context.Object,
            storage.Object,
            NullLogger<AssetReconciliationService>.Instance);

        await service.ReconcilePendingOrFailedLogsAsync(CancellationToken.None);

        Assert.Equal(expectedStatus, oldLog.Status);
        storage.Verify(s => s.DeleteFileAsync(orphanKey, It.IsAny<CancellationToken>()),
            initialStatus == "pending" ? Times.Never() : Times.Once());
    }
}
