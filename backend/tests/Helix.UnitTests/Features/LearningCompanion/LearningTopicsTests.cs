using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.QuestionCatalog;

namespace Helix.UnitTests.Features.LearningCompanion;

public class LearningTopicsTests
{
    [Fact]
    public void All_EachTopicHasAUniqueCodeUnderItsSkillAndBothNames()
    {
        Assert.Equal(LearningTopics.All.Count, LearningTopics.All.Select(t => t.Code).Distinct().Count());
        Assert.All(LearningTopics.All, topic =>
        {
            var skill = topic.Code.Split('.')[0] switch
            {
                "grammar" => CompanionSkills.Grammar,
                "vocab" => CompanionSkills.Vocabulary,
                "reading" => CompanionSkills.Reading,
                _ => null,
            };
            Assert.Equal(skill, topic.Skill);
            Assert.False(string.IsNullOrWhiteSpace(topic.NameVi), topic.Code);
            Assert.False(string.IsNullOrWhiteSpace(topic.NameEn), topic.Code);
        });
    }

    // Plan section 6.1: 17 grammar topics, 6 vocabulary topics by kind of mistake and 7 by theme, 5 reading topics, each skill with
    // an "other" topic so a label added later still has a place.
    [Theory]
    [InlineData(CompanionSkills.Grammar, 18)]
    [InlineData(CompanionSkills.Vocabulary, 14)]
    [InlineData(CompanionSkills.Reading, 6)]
    public void All_HasTheAgreedTopicsForEachSkill(string skill, int expected) =>
        Assert.Equal(expected, LearningTopics.All.Count(t => t.Skill == skill));

    [Theory]
    [InlineData(CompanionSkills.Grammar, "Past simple", "grammar.past")]
    [InlineData(CompanionSkills.Grammar, "Present simple: questions", "grammar.present")] // a "Group: detail" label goes by its group
    [InlineData(CompanionSkills.Grammar, "Past perfect and past simple", "grammar.past")]
    [InlineData(CompanionSkills.Grammar, "Conditional inversion", "grammar.inversion-emphasis")]
    [InlineData(CompanionSkills.Grammar, "Subject pronouns", "grammar.pronouns-possessives")]
    [InlineData(CompanionSkills.Vocabulary, "Collocations: do / make", "vocab.collocations")]
    [InlineData(CompanionSkills.Vocabulary, "Rooms in a house", "vocab.theme.home-school")]
    [InlineData(CompanionSkills.Vocabulary, "Vocabulary", "vocab.word-choice")]
    [InlineData(CompanionSkills.Reading, "Detail: reason", "reading.detail")]
    [InlineData(CompanionSkills.Reading, "Writer's attitude", "reading.inference")]
    [InlineData(CompanionSkills.Grammar, "Grammar", LearningTopics.GrammarOther)] // the bank's catch-all label names no point
    public void Of_ABankLabel_GivesItsTopic(string skill, string label, string expected) =>
        Assert.Equal(expected, LearningTopics.Of(skill, label));

    // A topic takes the labels about its point from any skill; the ledger row still keeps the question's real skill.
    [Theory]
    [InlineData("Word forms: aware", "vocab.word-forms")]
    [InlineData("Phrasal verbs", "vocab.phrasal-verbs")]
    [InlineData("Dependent prepositions: specialise in", "vocab.dependent-prepositions")]
    [InlineData("Telling the time", "vocab.theme.everyday")]
    public void Of_AGrammarLabelAboutWords_GivesAVocabularyTopic(string label, string expected) =>
        Assert.Equal(expected, LearningTopics.Of(CompanionSkills.Grammar, label));

    // Self-study items keep the label key, and the bank matches labels by key, so case, spaces and punctuation do not matter.
    [Theory]
    [InlineData("Grammar", "pastsimple")]
    [InlineData("Grammar", "  past   SIMPLE ")]
    [InlineData("grammar", "Past simple")]
    public void Of_MatchesALabelWhateverItsSpelling(string skill, string label) =>
        Assert.Equal("grammar.past", LearningTopics.Of(skill, label));

    [Theory]
    [InlineData(CompanionSkills.Grammar, "infinitive-after-want-to", "grammar.verb-patterns")]
    [InlineData(CompanionSkills.Grammar, "want-to-infinitive", "grammar.verb-patterns")]
    [InlineData(CompanionSkills.Grammar, "subject-pronoun-omission", "grammar.sentence-structure")]
    [InlineData(CompanionSkills.Grammar, "past-simple", "grammar.past")]
    [InlineData(CompanionSkills.Grammar, "verb-choice", "vocab.word-choice")]
    [InlineData(CompanionSkills.Vocabulary, "verb-collocation", "vocab.collocations")]
    public void Of_ARuleTagGeminiWroteOnASpeakingMistake_GivesItsTopic(string mistakeType, string tag, string expected) =>
        Assert.Equal(expected, LearningTopics.Of(mistakeType, tag));

    [Theory]
    [InlineData(CompanionSkills.Pronunciation, "pronunciation:/θ/", "sound./θ/")]
    [InlineData(CompanionSkills.Pronunciation, "pronunciation:/oʊ/", "sound./oʊ/")]
    [InlineData(CompanionSkills.Pronunciation, "sound./k/", "sound./k/")] // the DetailTag of a Fix it ledger row
    [InlineData(null, "pronunciation:/v/", "sound./v/")]
    public void Of_ASoundTag_GivesTheTopicOfThatSound(string? skill, string tag, string expected) =>
        Assert.Equal(expected, LearningTopics.Of(skill, tag));

    [Theory]
    [InlineData("word-stress")]
    [InlineData("pronunciation://")]
    [InlineData("pronunciation:/not a sound/")]
    public void Of_APronunciationMistakeWithoutAReadableSound_GivesTheOtherSoundTopic(string tag) =>
        Assert.Equal(LearningTopics.SoundOther, LearningTopics.Of(CompanionSkills.Pronunciation, tag));

    [Theory]
    [InlineData(CompanionSkills.Grammar, LearningTopics.GrammarOther)]
    [InlineData(CompanionSkills.Vocabulary, LearningTopics.VocabularyOther)]
    [InlineData(CompanionSkills.Reading, LearningTopics.ReadingOther)]
    public void Of_ALabelNotInTheTable_FallsIntoTheSkillsOtherTopic(string skill, string expected) =>
        Assert.Equal(expected, LearningTopics.Of(skill, "A label added after the table"));

    // A label the table does not know yet goes by its words (its group first, for a "Group: detail" label), so a label added to the bank
    // later, or an old speaking tag, still lands in a topic.
    [Theory]
    [InlineData(CompanionSkills.Grammar, "Future continuous", "grammar.future")]
    [InlineData(CompanionSkills.Grammar, "Countable and uncountable nouns", "grammar.nouns-articles")]
    [InlineData(CompanionSkills.Grammar, "Gerunds after like", "grammar.verb-patterns")]
    [InlineData(CompanionSkills.Grammar, "Reported speech: questions", "grammar.passive-reported")]
    [InlineData(CompanionSkills.Grammar, "Prepositions of movement", "grammar.prepositions")]
    [InlineData(CompanionSkills.Grammar, "Possessive adjectives: their", "grammar.pronouns-possessives")]
    [InlineData(CompanionSkills.Grammar, "Present perfect: lately", "grammar.perfect")]
    [InlineData(CompanionSkills.Grammar, "articles", "grammar.nouns-articles")]
    [InlineData(CompanionSkills.Vocabulary, "Phrasal verbs: give up", "vocab.phrasal-verbs")]
    [InlineData(CompanionSkills.Vocabulary, "Jobs: nurse", "vocab.theme.people")]
    [InlineData(CompanionSkills.Vocabulary, "Synonyms: big / large", "vocab.word-choice")]
    [InlineData(CompanionSkills.Vocabulary, "make-do", "vocab.collocations")]
    [InlineData(CompanionSkills.Reading, "Detail: date", "reading.detail")]
    [InlineData(CompanionSkills.Reading, "Reference words", "reading.vocab-in-context")]
    public void Of_ALabelNotInTheTable_GoesByItsWords(string skill, string label, string expected) =>
        Assert.Equal(expected, LearningTopics.Of(skill, label));

    // The words decide only for labels the table does not know, but they should file the reviewed labels the same way: this is how far
    // they can be trusted with a new one.
    [Fact]
    public void Keywords_FileAlmostEveryReviewedLabel_AsTheTableDoes()
    {
        var reviewed = LearningTopicLabels.Bank.Concat(LearningTopicLabels.SpeakingTags)
            .Where(row => LearningTopics.IsSpecific(row.Topic))
            .SelectMany(row => row.Labels.Select(label => (row.Skill, Label: label, row.Topic)))
            .ToList();

        var agreed = reviewed.Count(r => LearningTopicKeywords.Guess(r.Skill, r.Label) == r.Topic);

        Assert.True(agreed >= reviewed.Count * 0.95, $"The words file {agreed} of {reviewed.Count} reviewed labels as the table does.");
    }

    // The self-study writer may only use labels it is offered: the bank's, and one general label per topic for a point the bank has no
    // label for yet.
    [Theory]
    [InlineData(CompanionSkills.Grammar)]
    [InlineData(CompanionSkills.Vocabulary)]
    public void GeneralLabels_NameEveryTopicOfTheSkill_AndLeadBackToIt(string skill)
    {
        var labels = LearningTopics.GeneralLabels(skill);

        Assert.Equal(
            LearningTopics.All.Where(t => t.Skill == skill && LearningTopics.IsSpecific(t.Code)).Select(t => t.Code).Order(),
            labels.Select(l => LearningTopics.Of(skill, l)!).Order());
        Assert.All(labels, l => Assert.True(CatalogDetailLabel.NormalizeForAi(l)?.Label == l, $"'{l}' is not a label the catalog keeps as it is."));
    }

    [Theory]
    [InlineData("grammar.past", true)]
    [InlineData("sound./θ/", true)]
    [InlineData("grammar.other", false)]
    [InlineData("sound.other", false)]
    [InlineData(null, false)]
    public void IsSpecific_IsFalseForTheOtherTopicsAndForNoTopic(string? code, bool expected) =>
        Assert.Equal(expected, LearningTopics.IsSpecific(code));

    [Theory]
    [InlineData(CompanionSkills.Grammar, null)]
    [InlineData(CompanionSkills.Grammar, "   ")]
    [InlineData(CompanionSkills.Listening, "Detail")]
    [InlineData(CompanionSkills.Speaking, "past-simple")]
    [InlineData(null, "Past simple")]
    public void Of_NoLabelOrASkillWithoutTopics_GivesNoTopic(string? skill, string? label) =>
        Assert.Null(LearningTopics.Of(skill, label));

    // The extraction prompt of slice 2.2 picks a topic code itself.
    [Theory]
    [InlineData(CompanionSkills.Grammar, "grammar.past", "grammar.past")]
    [InlineData(CompanionSkills.Grammar, " Grammar.Past ", "grammar.past")]
    [InlineData(CompanionSkills.Grammar, "vocab.word-forms", "vocab.word-forms")]
    [InlineData(CompanionSkills.Pronunciation, "sound.other", "sound.other")]
    public void Of_ATopicCode_IsItsOwnTopic(string skill, string label, string expected) =>
        Assert.Equal(expected, LearningTopics.Of(skill, label));

    // Every label in the shared database on 2026-12-12 has a topic of its own (docs/development/learning-topics-mapping.md): only the
    // bank's catch-all "Grammar" label stays in "other".
    [Fact]
    public void Of_EveryBankLabelInTheSharedDatabase_HasATopic()
    {
        var labels = SharedDatabaseLabels.Bank().ToList();
        Assert.Equal(461, labels.Count);

        var inOther = labels.Where(l => IsOther(LearningTopics.Of(l.Skill, l.Label))).ToList();

        Assert.Equal((CompanionSkills.Grammar, "Grammar"), Assert.Single(inOther));
    }

    // The same for the rule tags Gemini wrote on speaking mistakes: only the tag that names no tense stays in "other".
    [Fact]
    public void Of_EverySpeakingTagInTheSharedDatabase_HasATopic()
    {
        var tags = SharedDatabaseLabels.SpeakingTags().ToList();
        Assert.Equal(69, tags.Count);

        var inOther = tags.Where(t => IsOther(LearningTopics.Of(t.Skill, t.Label))).ToList();

        Assert.Equal((CompanionSkills.Grammar, "verb-tense-usage"), Assert.Single(inOther));
    }

    [Fact]
    public void LabelTables_NeverGiveOneLabelTwoTopics()
    {
        var codes = LearningTopics.All.Select(t => t.Code).ToHashSet();
        var rows = LearningTopicLabels.Bank.Concat(LearningTopicLabels.SpeakingTags)
            .SelectMany(r => r.Labels.Select(label => (r.Skill, Key: CatalogDetailLabel.ToKey(label), r.Topic)))
            .ToList();

        Assert.All(rows, r => Assert.Contains(r.Topic, codes));
        Assert.All(rows, r => Assert.NotEqual("", r.Key));
        Assert.Empty(rows.GroupBy(r => (r.Skill, r.Key)).Where(g => g.Select(r => r.Topic).Distinct().Count() > 1).Select(g => g.Key));
    }

    [Fact]
    public void Find_GivesTheSkillAndNamesOfATopic()
    {
        var past = LearningTopics.Find("grammar.past");

        Assert.NotNull(past);
        Assert.Equal(CompanionSkills.Grammar, past.Skill);
        Assert.Equal("Thì quá khứ (đơn, tiếp diễn, used to, quá khứ hoàn thành)", past.NameVi);
        Assert.Equal("Past tenses (simple, continuous, used to, past perfect)", past.NameEn);
    }

    [Fact]
    public void Find_GivesEachSoundATopicOfItsOwn() =>
        Assert.Equal(new LearningTopic("sound./θ/", CompanionSkills.Pronunciation, "Âm /θ/", "The /θ/ sound"), LearningTopics.Find("sound./θ/"));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("grammar.unknown")]
    [InlineData("sound.//")]
    public void Find_AnUnknownCode_GivesNothing(string? code) => Assert.Null(LearningTopics.Find(code));

    private static bool IsOther(string? topic) => topic is null || topic.EndsWith(".other", StringComparison.Ordinal);
}
