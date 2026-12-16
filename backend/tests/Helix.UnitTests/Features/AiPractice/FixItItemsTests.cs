using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetFixItItems;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class FixItItemsTests
{
    private static AiRecordedMistakeItem Grammar(string id, string corrected, string status = "New") => new()
    {
        Id = id, SessionId = 1, MistakeType = "Grammar", OriginalExcerpt = "wrong", CorrectedExcerpt = corrected,
        Explanation = "why", MasteryStatus = status
    };

    private static AiRecordedMistakeItem Sound(string id, string phone, string examples) => new()
    {
        Id = id, SessionId = 1, MistakeType = "Pronunciation", OriginalExcerpt = examples,
        CorrectedExcerpt = $"/{phone}/ trong: {examples}", GrammarRuleTag = $"pronunciation:/{phone}/"
    };

    [Fact]
    public void Build_TakesTwoSentencesAndOneSound_SkippingOneWordFixes()
    {
        var items = GetFixItItemsQueryHandler.Build(
        [
            Grammar("g1", "went"),                       // one word: nothing to pronounce
            Grammar("g2", "I went to school"),
            Grammar("g3", "She doesn't like tea"),
            Grammar("g4", "There are many students"),
            Sound("s1", "θ", "think, both")
        ]);

        Assert.Equal(["g2", "g3", "s1"], items.Select(i => i.MistakeId));
        Assert.Equal("sound", items[2].Kind);
    }

    [Fact]
    public void Build_MasteredMistakesGoLast()
    {
        var items = GetFixItItemsQueryHandler.Build(
        [
            Grammar("done", "I went home", "Mastered"),
            Grammar("todo1", "She goes to school"),
            Grammar("todo2", "I am happy")
        ]);

        Assert.Equal(["todo1", "todo2"], items.Select(i => i.MistakeId));
    }

    [Fact]
    public void SoundItem_UsesTheBankDrillWordsPairsAndTip()
    {
        var item = GetFixItItemsQueryHandler.Build([Sound("s1", "θ", "think, both")]).Single();

        Assert.Equal("θ", item.Phone);
        Assert.Equal("think, three, thank, mouth", item.Target);
        Assert.Contains(item.Pairs, p => p is { Target: "think", Contrast: "sink" });
        Assert.False(string.IsNullOrWhiteSpace(item.TipVi));
    }

    [Fact]
    public void SoundTheBankDoesNotCover_FallsBackToTheLearnersOwnWords()
    {
        var mistake = Sound("s1", "ə", "about, sofa");
        var item = GetFixItItemsQueryHandler.Build([mistake]).Single();

        Assert.Equal("about, sofa", item.Target);
        Assert.Empty(item.Pairs);
        Assert.Equal(item.Target, MistakeMastery.FixItTarget(mistake)); // shown text == scored text
    }

    [Fact]
    public void CoveredSoundsArePreferredOverUncoveredOnes()
    {
        var item = GetFixItItemsQueryHandler.Build([Sound("s1", "ə", "about"), Sound("s2", "ʃ", "she")]).Single();
        Assert.Equal("s2", item.MistakeId);
    }

    [Theory]
    [InlineData("pronunciation:/θ/", "θ")]
    [InlineData("pronunciation:/iː/", "iː")]
    [InlineData("past_simple", null)]
    [InlineData(null, null)]
    public void PhoneFromTag_ReadsTheSound(string? tag, string? expected) =>
        Assert.Equal(expected, MinimalPairBank.PhoneFromTag(tag));

    private static async Task<IReadOnlyList<FixItItemDto>> Drill(long sessionOwner, params AiRecordedMistakeItem[] memory)
    {
        var session = new AiPracticeSession
        {
            Id = 5, StudentId = sessionOwner, Status = "Completed", CreatedAt = DateTimeOffset.UnixEpoch, CompletedAt = DateTimeOffset.UnixEpoch,
            SummaryFeedbackJson = JsonSerializer.Serialize(new GeminiSessionSummaryResult(80, 80, 80, "Nice",
            [
                new GeminiExtractedMistake("Grammar", "He go to school", "He goes to school", "why", "subject-verb-agreement", "grammar.present"),
                new GeminiExtractedMistake("Grammar", "She don't like it", "She doesn't like it", "why", "do-does", "grammar.present"),
            ])),
        };
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.AiPracticeSessions).Returns(new List<AiPracticeSession> { session }.BuildMockDbSet().Object);
        context.Setup(c => c.StudentAiMemories).Returns(new List<StudentAiMemory>
        {
            new() { StudentId = 10, LearningMemoryJson = JsonSerializer.Serialize(new LearningMemoryPayload { RecordedMistakes = [.. memory] }) },
        }.BuildMockDbSet().Object);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("10");
        return await new GetFixItItemsQueryHandler(context.Object, user.Object).Handle(new GetFixItItemsQuery(5), CancellationToken.None);
    }

    // The drill practises the call's own sentences, two of one topic included, even after a later call filed the topic again; each id
    // leads back to the topic's mistake in memory.
    [Fact]
    public async Task Handle_PractisesTheCallsOwnSentences_WithIdsThatLeadToTheTopicsMistake()
    {
        var items = await Drill(10, new AiRecordedMistakeItem
        {
            Id = "present", SessionId = 99, TopicCode = "grammar.present", OriginalExcerpt = "It rain", CorrectedExcerpt = "It rains",
        });

        Assert.Equal(["present~5~0", "present~5~1"], items.Select(i => i.MistakeId));
        Assert.Equal(["He goes to school", "She doesn't like it"], items.Select(i => i.Target));
    }

    [Fact]
    public async Task Handle_ATopicNoLongerInMemory_HasNothingToPractise() =>
        Assert.Empty(await Drill(10));

    [Fact]
    public async Task Handle_AnotherStudentsCall_GivesNothing() =>
        Assert.Empty(await Drill(11, new AiRecordedMistakeItem { Id = "present", TopicCode = "grammar.present" }));
}
