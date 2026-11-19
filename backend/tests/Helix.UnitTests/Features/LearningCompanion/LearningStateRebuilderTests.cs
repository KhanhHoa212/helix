using FluentValidation.TestHelper;
using Helix.API.Controllers;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.Commands;
using Helix.Domain.Entities;
using Helix.Shared.Constants;
using Helix.UnitTests.TestSupport;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.LearningCompanion;

public class LearningStateRebuilderTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 18, 10, 0, 0, TimeSpan.Zero);

    private static (Mock<IApplicationDbContext> Context, List<StudentAiMemory> Memories) Fixture(bool schema = true, params long[] studentsWithEvidence)
    {
        var ledger = new List<StudentLearningEvidence>();
        foreach (var student in studentsWithEvidence)
            ledger.Add(new StudentLearningEvidence
            {
                Id = ledger.Count + 1, StudentId = student, Source = EvidenceSources.MentorGrade, SourceRef = "r", Skill = CompanionSkills.Grammar,
                Finality = "Final", ScoreRatio = 0.8m, Weight = 1.0m, CefrBand = "B1", OccurredAt = Now.AddDays(-1), IdempotencyKey = "k" + ledger.Count,
            });
        var memories = new List<StudentAiMemory>();
        var context = MockDbSetFactory.CreateContext();
        context.SetupGet(c => c.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(ledger).Object);
        context.SetupGet(c => c.StudentAiMemories).Returns(MockDbSetFactory.Create(memories).Object);
        context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea>()).Object);
        context.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(schema);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        return (context, memories);
    }

    [Fact]
    public async Task Rebuild_APageThatIsFull_ReturnsTheCursorForTheNext()
    {
        // Students 3 and 3 again (two rows), 7 and 9: three students in all.
        var (context, memories) = Fixture(true, 3, 3, 7, 9);

        var first = await LearningStateRebuilder.RebuildAsync(context.Object, null, 0, 2, Now, CancellationToken.None);

        Assert.Equal(new RebuildLearningStateResult(2, 0, 0, 7), first);
        Assert.Equal([3L, 7L], memories.Select(m => m.StudentId).OrderBy(id => id));

        var second = await LearningStateRebuilder.RebuildAsync(context.Object, null, first.NextAfterStudentId!.Value, 2, Now, CancellationToken.None);

        Assert.Equal(new RebuildLearningStateResult(1, 0, 0, null), second);
        Assert.Equal(3, memories.Count);
    }

    [Fact]
    public async Task Rebuild_OneStudent_NeverReturnsACursor()
    {
        var (context, memories) = Fixture(true, 3, 7);

        var result = await LearningStateRebuilder.RebuildAsync(context.Object, 7, 0, 100, Now, CancellationToken.None);

        Assert.Equal(new RebuildLearningStateResult(1, 0, 0, null), result);
        Assert.Equal(7, Assert.Single(memories).StudentId);
    }

    [Fact]
    public async Task Rebuild_AStudentWithoutEvidence_IsSkipped()
    {
        var (context, memories) = Fixture(true, 3);

        var result = await LearningStateRebuilder.RebuildAsync(context.Object, 42, 0, 100, Now, CancellationToken.None);

        Assert.Equal(new RebuildLearningStateResult(0, 1, 0, null), result);
        Assert.Empty(memories);
    }

    [Fact]
    public async Task Rebuild_APageSizeBeyondTheLimit_IsClamped()
    {
        var (context, _) = Fixture(true, 1, 2, 3);

        var result = await LearningStateRebuilder.RebuildAsync(context.Object, null, 0, 5000, Now, CancellationToken.None);

        Assert.Equal(new RebuildLearningStateResult(3, 0, 0, null), result);
    }

    [Fact]
    public async Task Handler_WhenTheLedgerDoesNotExistYet_SaysSoInsteadOfPretendingToRebuild()
    {
        var (context, _) = Fixture(schema: false);
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(Now.UtcDateTime);
        var handler = new RebuildLearningStateCommandHandler(context.Object, clock.Object, NullLogger<RebuildLearningStateCommandHandler>.Instance);

        var error = await Assert.ThrowsAsync<ConflictException>(() =>
            handler.Handle(new RebuildLearningStateCommand(null), CancellationToken.None));

        Assert.Equal("LEARNING_LEDGER_SCHEMA_REQUIRED", error.Code);
    }

    [Fact]
    public async Task Handler_RebuildsWithTheClockOfTheServer()
    {
        var (context, memories) = Fixture(true, 7);
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(Now.UtcDateTime);
        var handler = new RebuildLearningStateCommandHandler(context.Object, clock.Object, NullLogger<RebuildLearningStateCommandHandler>.Instance);

        var result = await handler.Handle(new RebuildLearningStateCommand(7), CancellationToken.None);

        Assert.Equal(1, result.Rebuilt);
        Assert.Equal(Now, Assert.Single(memories).UpdatedAt);
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(100, true)]
    [InlineData(101, false)]
    public void Validator_LimitsThePageSize(int take, bool valid)
    {
        var result = new RebuildLearningStateCommandValidator().TestValidate(new RebuildLearningStateCommand(null, 0, take));

        Assert.Equal(valid, result.IsValid);
    }

    [Fact]
    public void Validator_RejectsANegativeCursorAndAnEmptyStudentId()
    {
        var validator = new RebuildLearningStateCommandValidator();

        Assert.False(validator.Validate(new RebuildLearningStateCommand(null, -1, 10)).IsValid);
        Assert.False(validator.Validate(new RebuildLearningStateCommand(0, 0, 10)).IsValid);
    }

    [Fact]
    public void Command_IsAuditedWithoutAnyPersonalData()
    {
        var audited = (Helix.Application.Common.Security.IAuditableCommand)new RebuildLearningStateCommand(7);

        Assert.Equal("LearningState.Rebuilt", audited.AuditAction);
        Assert.Equal("7", audited.AuditEntityId);
        Assert.Equal("Single", audited.AuditDetails);
    }

    [Fact]
    public void Controller_IsOnlyForAdmins()
    {
        var authorize = Assert.Single(typeof(LearningCompanionController).GetCustomAttributes(typeof(AuthorizeAttribute), true).Cast<AuthorizeAttribute>());

        Assert.Equal(Policies.AdminOnly, authorize.Policy);
    }
}
