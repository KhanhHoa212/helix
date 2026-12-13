using Helix.Application.Features.AiPractice.Common;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>
/// How typed answers are compared with the transcript. frontend/scripts/listening-text.unit.test.mjs checks the browser's
/// copy of these rules (listeningText.ts) with the same cases: keep the two in step.
/// </summary>
public class ListeningTextAnswersTests
{
    [Theory]
    [InlineData("Don't", "do not")]
    [InlineData("It’s", "it is")]
    [InlineData("can't", "can not")]
    [InlineData("We'll", "we will")]
    [InlineData("dont", "do not")]              // typed without the apostrophe
    [InlineData("youre", "you are")]
    [InlineData("its", "it's")]                 // the same sounds
    [InlineData("thirteen", "13")]
    [InlineData("1,000", "thousand")]
    [InlineData("Hello, WORLD!", "hello world")]
    public void Tokens_IgnoreWhatYouCannotHear(string written, string same) =>
        Assert.Equal(ListeningTextAnswers.Tokens(same), ListeningTextAnswers.Tokens(written));

    [Theory]
    [InlineData("remember", "remeber", true)]   // one slipped letter in a long word
    [InlineData("colour", "color", true)]
    [InlineData("thirteen", "13", true)]
    [InlineData("thirteen", "thirty", false)]   // telling these apart is the listening
    [InlineData("live", "life", false)]         // short words must be exact
    [InlineData("answers", "answer", false)]    // a final s or d changes the word
    [InlineData("close", "closed", false)]
    [InlineData("1000", "100", false)]
    [InlineData("dream", "dream book", false)]
    [InlineData("dream", "", false)]
    public void GapMatches_ForgivesSpellingSlipsButNotWhatYouHear(string expected, string typed, bool right) =>
        Assert.Equal(right, ListeningTextAnswers.GapMatches(expected, typed));

    [Fact]
    public void Dictation_AllowsOneWrongMissingOrExtraWordInSix()
    {
        const string sentence = "We still do not have any definite answers."; // 8 words

        Assert.Equal(1, ListeningTextAnswers.AllowedDictationMistakes(8));
        Assert.True(ListeningTextAnswers.DictationMatches(sentence, "We still don't have any definite answers"));
        Assert.True(ListeningTextAnswers.DictationMatches(sentence, "we still do not have the definite answers"));
        Assert.Equal(2, ListeningTextAnswers.DictationMistakes(sentence, "we still have any definite answers"));
        Assert.False(ListeningTextAnswers.DictationMatches(sentence, "we still have any definite answers"));
        Assert.False(ListeningTextAnswers.DictationMatches(sentence, ""));
        // Fewer than six words: every word must be right.
        Assert.False(ListeningTextAnswers.DictationMatches("I like green tea.", "I like green team"));
    }

    [Fact]
    public void Words_KeepWhereEachWordIsSoItCanBeBlanked()
    {
        var words = ListeningTextAnswers.Words("I don't know, 1,000 times!");

        Assert.Equal(["I", "don't", "know", "1,000", "times"], words.Select(w => w.Text));
        Assert.Equal(["do", "not"], words[1].Tokens);
        Assert.Equal(["1000"], words[3].Tokens);
        Assert.Equal(14, words[3].Index);
    }
}
