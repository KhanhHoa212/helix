using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.Commands;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using FluentValidation.TestHelper;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>Reading a saved placement result into the ledger, for a test that has just ended and for a result saved long ago.</summary>
public class PlacementLedgerTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 18, 10, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Done = Now.AddMinutes(-10);
    private static PlacementPolicyInput Policy => new("A2", ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"], 24, 40, 8, 30, 1, 4, 75, 50, 3);

    private sealed class Fixture
    {
        public List<ResultEstimate> Estimates { get; } = [];
        public List<AssessmentAttempt> Attempts { get; } = [];
        public List<AttemptDeliverySnapshot> Snapshots { get; } = [];
        public List<StudentLearningEvidence> Ledger { get; } = [];
        public List<StudentAiMemory> Memories { get; } = [];
        public Mock<IApplicationDbContext> Context { get; } = MockDbSetFactory.CreateContext();

        public Fixture(bool schema = true)
        {
            Context.SetupGet(c => c.ResultEstimates).Returns(MockDbSetFactory.Create(Estimates).Object);
            Context.SetupGet(c => c.AssessmentAttempts).Returns(MockDbSetFactory.Create(Attempts).Object);
            Context.SetupGet(c => c.AttemptDeliverySnapshots).Returns(MockDbSetFactory.Create(Snapshots).Object);
            Context.SetupGet(c => c.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(Ledger).Object);
            Context.SetupGet(c => c.StudentAiMemories).Returns(MockDbSetFactory.Create(Memories).Object);
            Context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(new List<SkillArea>()).Object);
            Context.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(schema);
            Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }

        /// <summary>A finished attempt with a saved result: one skill with a level that held up, one answered but without a level.</summary>
        public void Finished(long attempt, long student = 7, string method = AdaptivePlacementPolicy.Algorithm, string? rawEvidence = null)
        {
            var result = new AdaptivePlacementResult(attempt, student, Done, "Completed", "StudentFinished", "Provisional", "A2", 9, 20,
                method,
            [
                new(1, "Grammar", 10, 8, 10, "A2", [new("A2", 4, 4, 4), new("B1", 6, 4, 6)]),
                new(2, "Vocabulary", 10, 1, 10, null, [new("A2", 5, 1, 5), new("B1", 5, 0, 5)]),
            ]);
            Attempts.Add(new AssessmentAttempt { Id = attempt, StudentId = student });
            Snapshots.Add(new AttemptDeliverySnapshot { AttemptId = attempt, PolicySnapshotJson = AdaptivePlacementPolicy.Snapshot(Policy,
                new Dictionary<string, int> { ["Grammar"] = 1, ["Vocabulary"] = 2, ["Reading"] = 3 }) });
            Estimates.Add(new ResultEstimate { Id = attempt * 10, AttemptId = attempt, IsCurrent = true, MethodVersion = method,
                EvidenceSummaryJson = rawEvidence ?? AdaptivePlacementPolicy.Write(result) });
        }
    }

    [Fact]
    public async Task RecordAttempt_ForAFinishedTest_AddsOneRowPerSkillAnsweredAndReportsTheStudent()
    {
        var f = new Fixture();
        f.Finished(1);

        var entry = await PlacementLedger.RecordAttemptAsync(f.Context.Object, 1, Now, CancellationToken.None);

        Assert.Equal(new PlacementLedgerEntry(7, 2), entry);
        Assert.Equal(["Grammar", "Vocabulary"], f.Ledger.Select(r => r.Skill).Order());
        var grammar = f.Ledger.Single(r => r.Skill == "Grammar");
        Assert.Equal(("Final", "A2", 1.0m), (grammar.Finality, grammar.CefrBand, grammar.Weight));
        var vocabulary = f.Ledger.Single(r => r.Skill == "Vocabulary");
        Assert.Equal(("Provisional", (string?)null, 0.5m, true), (vocabulary.Finality, vocabulary.CefrBand, vocabulary.Weight, vocabulary.NeedsRecheck));
    }

    [Fact]
    public async Task RecordAttempt_AgainForTheSameAttempt_AddsNothing()
    {
        var f = new Fixture();
        f.Finished(1);
        await PlacementLedger.RecordAttemptAsync(f.Context.Object, 1, Now, CancellationToken.None);

        var again = await PlacementLedger.RecordAttemptAsync(f.Context.Object, 1, Now.AddHours(1), CancellationToken.None);

        Assert.Equal(new PlacementLedgerEntry(7, 0), again);
        Assert.Equal(2, f.Ledger.Count);
    }

    [Fact]
    public async Task RecordAttempt_WhenTheLedgerDoesNotExistYet_RecordsNothing()
    {
        var f = new Fixture(schema: false);
        f.Finished(1);

        Assert.Null(await PlacementLedger.RecordAttemptAsync(f.Context.Object, 1, Now, CancellationToken.None));
        Assert.Empty(f.Ledger);
    }

    [Fact]
    public async Task RecordAttempt_ForATestWithNoSavedResult_RecordsNothing()
    {
        // A cancelled or still running test has no result estimate.
        var f = new Fixture();
        f.Attempts.Add(new AssessmentAttempt { Id = 5, StudentId = 7 });

        Assert.Null(await PlacementLedger.RecordAttemptAsync(f.Context.Object, 5, Now, CancellationToken.None));
        Assert.Empty(f.Ledger);
    }

    [Fact]
    public async Task RecordAttempt_ForAnAlgorithmItDoesNotKnow_RecordsNothing()
    {
        var f = new Fixture();
        f.Finished(1, method: "some-future-algorithm");

        Assert.Null(await PlacementLedger.RecordAttemptAsync(f.Context.Object, 1, Now, CancellationToken.None));
    }

    [Theory]
    [InlineData("{not json")]
    [InlineData("null")]
    public async Task RecordAttempt_ForAResultThatCannotBeRead_RecordsNothingInsteadOfFailing(string raw)
    {
        var f = new Fixture();
        f.Finished(1, rawEvidence: raw);

        Assert.Null(await PlacementLedger.RecordAttemptAsync(f.Context.Object, 1, Now, CancellationToken.None));
        Assert.Empty(f.Ledger);
    }

    // ---- the backfill command

    private static BackfillPlacementEvidenceCommandHandler Handler(Fixture f)
    {
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(Now.UtcDateTime);
        return new BackfillPlacementEvidenceCommandHandler(f.Context.Object, clock.Object, NullLogger<BackfillPlacementEvidenceCommandHandler>.Instance);
    }

    [Fact]
    public async Task Backfill_GoesThroughSavedResultsAPageAtATime_AndRefreshesTheStudentsItChanged()
    {
        var f = new Fixture();
        f.Finished(1, student: 7);
        f.Finished(2, student: 8);
        f.Finished(3, student: 9);

        var first = await Handler(f).Handle(new BackfillPlacementEvidenceCommand(null, 0, 2), CancellationToken.None);

        Assert.Equal(new BackfillPlacementEvidenceResult(2, 2, 0, 0, 2), first);
        Assert.Equal([7L, 8L], f.Memories.Select(m => m.StudentId).Order());

        var second = await Handler(f).Handle(new BackfillPlacementEvidenceCommand(null, first.NextAfterAttemptId!.Value, 2), CancellationToken.None);

        Assert.Equal(new BackfillPlacementEvidenceResult(1, 1, 0, 0, null), second);
        Assert.Equal(6, f.Ledger.Count);
    }

    [Fact]
    public async Task Backfill_RunTwice_ChangesNothingTheSecondTime()
    {
        var f = new Fixture();
        f.Finished(1);
        await Handler(f).Handle(new BackfillPlacementEvidenceCommand(null), CancellationToken.None);

        var again = await Handler(f).Handle(new BackfillPlacementEvidenceCommand(null), CancellationToken.None);

        Assert.Equal(new BackfillPlacementEvidenceResult(1, 0, 1, 0, null), again);
        Assert.Equal(2, f.Ledger.Count);
    }

    [Fact]
    public async Task Backfill_OneAttempt_NeverReturnsACursor()
    {
        var f = new Fixture();
        f.Finished(1);
        f.Finished(2);

        var result = await Handler(f).Handle(new BackfillPlacementEvidenceCommand(2), CancellationToken.None);

        Assert.Equal(new BackfillPlacementEvidenceResult(1, 1, 0, 0, null), result);
        Assert.All(f.Ledger, row => Assert.Equal("2", row.SourceRef));
    }

    [Fact]
    public async Task Backfill_WhenTheLedgerDoesNotExistYet_SaysSo()
    {
        var f = new Fixture(schema: false);
        f.Finished(1);

        var error = await Assert.ThrowsAsync<ConflictException>(() =>
            Handler(f).Handle(new BackfillPlacementEvidenceCommand(null), CancellationToken.None));

        Assert.Equal("LEARNING_LEDGER_SCHEMA_REQUIRED", error.Code);
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(100, true)]
    [InlineData(101, false)]
    public void Validator_LimitsThePageSize(int take, bool valid) =>
        Assert.Equal(valid, new BackfillPlacementEvidenceCommandValidator().TestValidate(new BackfillPlacementEvidenceCommand(null, 0, take)).IsValid);

    [Fact]
    public void Validator_RejectsANegativeCursorAndAnEmptyAttemptId()
    {
        var validator = new BackfillPlacementEvidenceCommandValidator();

        Assert.False(validator.Validate(new BackfillPlacementEvidenceCommand(null, -1, 10)).IsValid);
        Assert.False(validator.Validate(new BackfillPlacementEvidenceCommand(0, 0, 10)).IsValid);
    }

    [Fact]
    public void Command_IsAuditedWithoutAnyPersonalData()
    {
        var audited = (Helix.Application.Common.Security.IAuditableCommand)new BackfillPlacementEvidenceCommand(9);

        Assert.Equal("LearningEvidence.PlacementBackfilled", audited.AuditAction);
        Assert.Equal("9", audited.AuditEntityId);
        Assert.Equal("Single", audited.AuditDetails);
    }
}
