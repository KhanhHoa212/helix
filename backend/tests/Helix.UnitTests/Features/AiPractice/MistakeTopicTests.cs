using Helix.Application.Features.AiPractice.Common;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>The shared topic a speaking mistake is recorded under (learning-profile plan, slice 2.2).</summary>
public class MistakeTopicTests
{
    [Theory]
    [InlineData("Grammar", "grammar.past", "past-simple", "grammar.past")]                  // the topic the report picked
    [InlineData("Grammar", " Grammar.Past ", "past-simple", "grammar.past")]
    [InlineData("Grammar", "vocab.collocations", "make-a-mistake", "vocab.collocations")]   // a topic may take a mistake of the other type
    [InlineData("Grammar", null, "want-to-infinitive", "grammar.verb-patterns")]           // a report written before topics: its rule tag
    [InlineData("Grammar", "grammar.made-up", "past-simple", "grammar.past")]               // a code not on the list: the rule tag decides
    [InlineData("Grammar", "reading.detail", "past-simple", "grammar.past")]                // never a reading topic for something said
    [InlineData("Vocabulary", null, "a-tag-not-in-the-table", "vocab.other")]
    [InlineData("Grammar", null, "", "grammar.other")]
    [InlineData("Spelling", null, "past-simple", "grammar.past")]                           // an unknown type is read as grammar
    [InlineData("Grammar", null, "pronunciation:/θ/", "grammar.other")]                      // only a measured sound has a sound topic
    [InlineData("Vocabulary", null, "reading.detail", "vocab.other")]                        // nor a reading topic through its rule tag
    public void Of_AGrammarOrVocabularyMistake_GivesItsTopic(string type, string? code, string tag, string expected) =>
        Assert.Equal(expected, MistakeTopic.Of(type, code, tag));

    [Theory]
    [InlineData(null, "pronunciation:/θ/", "sound./θ/")]
    [InlineData("grammar.past", "pronunciation:/θ/", "sound./θ/")] // a weak sound is always the topic of its sound
    [InlineData(null, "word-stress", "sound.other")]
    public void Of_AWeakSound_GivesTheTopicOfItsSound(string? code, string tag, string expected) =>
        Assert.Equal(expected, MistakeTopic.Of("Pronunciation", code, tag));
}
