using Helix.Application.Features.AiPractice.Common;
using Helix.Infrastructure.Services;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>What the partner remembers about the student between calls: a short, deduplicated list of facts.</summary>
public class MemoryNotesTests
{
    [Fact]
    public void Merge_AppendsNewNotes_TrimsThem_AndDropsEmptyOnes()
    {
        var merged = MemoryNotes.Merge(["The student has a cat called Mochi."], ["  The student likes football. ", "", "   ", null!]);

        Assert.Equal(["The student has a cat called Mochi.", "The student likes football."], merged);
    }

    [Fact]
    public void Merge_ListsARepeatedFactOnce_AndMovesItToTheEnd()
    {
        var merged = MemoryNotes.Merge(["The student likes football.", "The student has a cat."], ["the student likes FOOTBALL."]);

        Assert.Equal(["The student has a cat.", "the student likes FOOTBALL."], merged);
    }

    [Fact]
    public void Merge_KeepsOnlyTheNewestNotes()
    {
        var old = Enumerable.Range(1, MemoryNotes.MaxNotes).Select(i => $"The student fact {i}.").ToList();

        var merged = MemoryNotes.Merge(old, ["The student fact new."]);

        Assert.Equal(MemoryNotes.MaxNotes, merged.Count);
        Assert.Equal("The student fact 2.", merged[0]);
        Assert.Equal("The student fact new.", merged[^1]);
    }

    [Fact]
    public void Merge_CutsAVeryLongNote()
    {
        var merged = MemoryNotes.Merge(null, [new string('a', 500)]);

        Assert.Single(merged);
        Assert.True(merged[0].Length <= MemoryNotes.MaxLength);
    }

    [Fact]
    public void Merge_WithNothing_IsEmpty() => Assert.Empty(MemoryNotes.Merge(null, null));

    [Fact]
    public void ThePromptMentionsMemory_OnlyWhenThereIsSomethingToRemember()
    {
        Assert.Equal("", GeminiPersonalizationService.DescribeMemory(null));
        Assert.Equal("", GeminiPersonalizationService.DescribeMemory([]));

        var text = GeminiPersonalizationService.DescribeMemory(["The student has a cat called Mochi."]);

        Assert.Contains("- The student has a cat called Mochi.", text);
        Assert.Contains("never recite", text, StringComparison.OrdinalIgnoreCase);
    }
}
