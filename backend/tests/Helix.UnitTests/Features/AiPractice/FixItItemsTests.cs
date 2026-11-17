using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetFixItItems;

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
}
