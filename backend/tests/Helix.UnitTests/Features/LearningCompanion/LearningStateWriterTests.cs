using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.LearningCompanion;

public class LearningStateWriterTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 18, 10, 0, 0, TimeSpan.Zero);
    private const long Student = 7;

    private sealed class Fixture
    {
        public List<StudentLearningEvidence> Ledger { get; } = [];
        public List<StudentAiMemory> Memories { get; } = [];
        public List<SkillArea> Areas { get; } = [new() { Id = 11, Name = "Grammar" }, new() { Id = 12, Name = "Vocabulary" }];
        public Mock<IApplicationDbContext> Context { get; } = MockDbSetFactory.CreateContext();
        private long _nextId = 1;

        public Fixture(bool schema = true)
        {
            Context.SetupGet(c => c.LearningEvidenceLedger).Returns(MockDbSetFactory.Create(Ledger).Object);
            Context.SetupGet(c => c.StudentAiMemories).Returns(MockDbSetFactory.Create(Memories).Object);
            Context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(Areas).Object);
            Context.Setup(c => c.HasLearningLedgerSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(schema);
            Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }

        public StudentLearningEvidence Add(string skill, string finality, decimal? score, decimal weight, string? band = null,
            double daysAgo = 1, string source = EvidenceSources.MentorGrade, long student = Student)
        {
            var row = new StudentLearningEvidence
            {
                Id = _nextId++, StudentId = student, Source = source, SourceRef = $"r{_nextId}", Skill = skill, Finality = finality,
                ScoreRatio = score, Weight = weight, CefrBand = band, OccurredAt = Now.AddDays(-daysAgo), RecordedAt = Now,
                IdempotencyKey = $"k{_nextId}",
            };
            Ledger.Add(row);
            return row;
        }

        public Task<LearningStateOutcome> Refresh() =>
            LearningStateWriter.RefreshAsync(Context.Object, Student, Now, CancellationToken.None);
    }

    private static JsonElement Stored(Fixture f) => JsonDocument.Parse(Assert.Single(f.Memories).SkillMasteryJson).RootElement;

    [Fact]
    public async Task Refresh_WithAPlacementLevel_WritesVersion2WithTheMeasuredLevel()
    {
        var f = new Fixture();
        f.Add(CompanionSkills.Grammar, "Final", 0.8m, 1.0m, "B1", source: EvidenceSources.Placement);

        var outcome = await f.Refresh();

        Assert.Equal(LearningStateOutcome.Written, outcome);
        var state = Stored(f);
        Assert.Equal(2, state.GetProperty("version").GetInt32());
        Assert.Equal(1, state.GetProperty("ledgerRows").GetInt32());
        var skills = state.GetProperty("skills").EnumerateArray().ToDictionary(s => s.GetProperty("skill").GetString()!);
        Assert.Equal(7, skills.Count);
        Assert.Equal("B1", skills[CompanionSkills.Grammar].GetProperty("measured").GetProperty("band").GetString());
        Assert.Equal("Placement", skills[CompanionSkills.Grammar].GetProperty("measured").GetProperty("source").GetString());
        Assert.Equal("NoData", skills[CompanionSkills.Speaking].GetProperty("status").GetString());
        Assert.Equal(JsonValueKind.Null, skills[CompanionSkills.Speaking].GetProperty("measured").ValueKind);
    }

    [Fact]
    public async Task Refresh_KeepsTheStrongestAndWeakestShapeThatOlderReadersExpect()
    {
        var f = new Fixture();
        f.Add(CompanionSkills.Grammar, "Final", 0.9m, 1.0m);
        f.Add(CompanionSkills.Grammar, "Final", 0.9m, 1.0m);
        f.Add(CompanionSkills.Vocabulary, "Final", 0.4m, 1.0m);
        f.Add(CompanionSkills.Vocabulary, "Final", 0.4m, 1.0m);

        await f.Refresh();

        // The same shape GetStudentAiContextQuery reads: { id, name, percent }.
        var old = JsonSerializer.Deserialize<OlderReaderPayload>(Assert.Single(f.Memories).SkillMasteryJson,
            new JsonSerializerOptions { PropertyNameCaseInsensitive = true })!;
        Assert.Equal(new SkillHighlightDto(11, "Grammar", 90), old.StrongestSkill);
        Assert.Equal(new SkillHighlightDto(12, "Vocabulary", 40), old.WeakestSkill);
    }

    private sealed class OlderReaderPayload
    {
        public SkillHighlightDto? StrongestSkill { get; set; }
        public SkillHighlightDto? WeakestSkill { get; set; }
    }

    [Fact]
    public async Task Refresh_WithTooLittleEvidenceToRank_NamesNoStrongestOrWeakest()
    {
        var f = new Fixture();
        f.Add(CompanionSkills.Grammar, "Final", 0.9m, 1.0m);

        await f.Refresh();

        var state = Stored(f);
        Assert.Equal(JsonValueKind.Null, state.GetProperty("strongestSkill").ValueKind);
        Assert.Equal(JsonValueKind.Null, state.GetProperty("weakestSkill").ValueKind);
    }

    [Fact]
    public async Task Refresh_WithNoEvidence_WritesNothingAndCreatesNoRow()
    {
        var f = new Fixture();
        f.Add(CompanionSkills.Grammar, "Final", 0.9m, 1.0m, student: 99);

        var outcome = await f.Refresh();

        Assert.Equal(LearningStateOutcome.NoEvidence, outcome);
        Assert.Empty(f.Memories);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Refresh_WhenTheLedgerDoesNotExistYet_DoesNothing()
    {
        var f = new Fixture(schema: false);

        var outcome = await f.Refresh();

        Assert.Equal(LearningStateOutcome.SchemaMissing, outcome);
        Assert.Empty(f.Memories);
    }

    [Fact]
    public async Task Refresh_LeavesTheOtherMemoryColumnsAlone()
    {
        var f = new Fixture();
        f.Memories.Add(new StudentAiMemory
        {
            Id = 1, StudentId = Student, LearningMemoryJson = "{\"activeWeaknesses\":[\"x\"]}",
            CoreProfileJson = "{\"goals\":[\"travel\"]}", EffectiveCefrLevel = "A2",
        });
        f.Add(CompanionSkills.Grammar, "Final", 0.8m, 1.0m, "B1");

        await f.Refresh();

        var memory = Assert.Single(f.Memories);
        Assert.Equal("{\"activeWeaknesses\":[\"x\"]}", memory.LearningMemoryJson);
        Assert.Equal("{\"goals\":[\"travel\"]}", memory.CoreProfileJson);
        Assert.Equal("A2", memory.EffectiveCefrLevel);
        Assert.Contains("\"version\":2", memory.SkillMasteryJson);
        Assert.Equal(Now, memory.UpdatedAt);
    }

    [Fact]
    public async Task Refresh_WhenASavedStateWasBuiltFromMoreEvidence_DoesNotOverwriteIt()
    {
        var f = new Fixture();
        f.Memories.Add(new StudentAiMemory { Id = 1, StudentId = Student, SkillMasteryJson = "{\"version\":2,\"ledgerRows\":5}" });
        f.Add(CompanionSkills.Grammar, "Final", 0.8m, 1.0m, "B1");

        var outcome = await f.Refresh();

        Assert.Equal(LearningStateOutcome.Superseded, outcome);
        Assert.Equal("{\"version\":2,\"ledgerRows\":5}", Assert.Single(f.Memories).SkillMasteryJson);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Refresh_ReadsALevelMeasuredLongAgoButCountsItAlmostNothing()
    {
        var f = new Fixture();
        f.Add(CompanionSkills.Grammar, "Final", 0.8m, 1.0m, "A2", daysAgo: 200, source: EvidenceSources.Placement);
        f.Add(CompanionSkills.Grammar, "Final", 0.8m, 1.0m, "B1", daysAgo: 190, source: EvidenceSources.Placement);
        f.Add(CompanionSkills.Grammar, "Provisional", 0.1m, 0.4m, null, daysAgo: 300, source: EvidenceSources.Workout);

        await f.Refresh();

        var grammar = Stored(f).GetProperty("skills").EnumerateArray().Single(s => s.GetProperty("skill").GetString() == "Grammar");
        Assert.Equal("B1", grammar.GetProperty("measured").GetProperty("band").GetString());
        // Only the latest old measurement is read, and the old practice row is outside the window.
        Assert.Equal(1, grammar.GetProperty("evidenceCount").GetInt32());
        Assert.True(grammar.GetProperty("confidence").GetDecimal() < 0.01m);
        // The total still counts every row, because it decides which saved state is the newer one.
        Assert.Equal(3, Stored(f).GetProperty("ledgerRows").GetInt32());
    }

    [Fact]
    public async Task Refresh_TwiceOnTheSameLedger_GivesTheSameState()
    {
        var f = new Fixture();
        f.Add(CompanionSkills.Grammar, "Final", 0.8m, 1.0m, "B1");
        f.Add(CompanionSkills.Reading, "Provisional", 0.6m, 0.4m);

        await f.Refresh();
        var first = Assert.Single(f.Memories).SkillMasteryJson;
        await f.Refresh();

        Assert.Equal(first, Assert.Single(f.Memories).SkillMasteryJson);
    }

    [Fact]
    public async Task Refresh_WhenStorageFails_ReturnsFailedInsteadOfBreakingTheCaller()
    {
        var f = new Fixture();
        f.Add(CompanionSkills.Grammar, "Final", 0.8m, 1.0m, "B1");
        f.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new InvalidOperationException("storage down"));

        var outcome = await f.Refresh();

        Assert.Equal(LearningStateOutcome.Failed, outcome);
    }

    [Fact]
    public async Task Refresh_WhenCancelled_StillPropagatesTheCancellation()
    {
        var f = new Fixture();
        f.Add(CompanionSkills.Grammar, "Final", 0.8m, 1.0m, "B1");
        f.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new OperationCanceledException());

        await Assert.ThrowsAsync<OperationCanceledException>(f.Refresh);
    }

    // The rows reach the projector in the order they were recorded, so of two rows of one record dated alike the later one counts. The row
    // count still says how many rows the ledger holds.
    [Fact]
    public async Task Refresh_ARecordRecordedTwiceAtTheSameMoment_UsesTheRowRecordedLast()
    {
        var f = new Fixture();
        var first = f.Add(CompanionSkills.Grammar, "Final", 0.2m, 1.0m);
        var second = f.Add(CompanionSkills.Grammar, "Final", 0.9m, 1.0m);
        second.SourceRef = first.SourceRef;
        // Listed newest first: the writer orders them by id itself.
        f.Ledger.Reverse();

        await f.Refresh();

        var state = Stored(f);
        Assert.Equal(2, state.GetProperty("ledgerRows").GetInt32());
        var grammar = state.GetProperty("skills").EnumerateArray().Single(s => s.GetProperty("skill").GetString() == CompanionSkills.Grammar);
        Assert.Equal(0.9m, grammar.GetProperty("score").GetDecimal());
        Assert.Equal(1, grammar.GetProperty("evidenceCount").GetInt32());
    }
}
