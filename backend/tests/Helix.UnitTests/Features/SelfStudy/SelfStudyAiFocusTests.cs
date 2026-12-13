using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Ai;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>
/// What the self-study question writer is asked to focus on (slice 3.3): the student's weak knowledge points, and the topics the student
/// keeps saying wrong when speaking, so the bank has questions on them before a review step asks for them.
/// </summary>
public class SelfStudyAiFocusTests
{
    private static AiRecordedMistakeItem Said(string id, string topic, int times = 1, string status = "New", string type = "Grammar") =>
        new() { Id = id, TopicCode = topic, MistakeType = type, MasteryStatus = status, OccurrenceCount = times, GrammarRuleTag = id };

    private static BankQuestion Q(long id, string label) => new(id, id, "A1", CatalogKey(label), label);

    private static string CatalogKey(string label) => Application.Features.QuestionCatalog.CatalogDetailLabel.ToKey(label)!;

    [Fact]
    public void SpokenTopics_AreTheSkillsTopicsOfOpenWrittenMistakes_MostSaidFirst()
    {
        var mistakes = new[]
        {
            Said("a", "grammar.questions", times: 1),
            Said("b", "grammar.past", times: 2),
            Said("c", "grammar.past", times: 2),
            Said("done", "grammar.modals", status: "Mastered"),
            Said("other", "grammar.other"),
            Said("word", "vocab.collocations", type: "Vocabulary"),
            Said("sound", "sound./z/", type: "Pronunciation"),
        };

        Assert.Equal(["grammar.past", "grammar.questions"], SelfStudyAiTrigger.SpokenTopics(mistakes, CompanionSkills.Grammar));
        Assert.Equal(["vocab.collocations"], SelfStudyAiTrigger.SpokenTopics(mistakes, CompanionSkills.Vocabulary));
    }

    // A topic said wrong is named by its general label: one label per topic, which the writer is always offered.
    [Fact]
    public void FocusLabels_WeakPointsFirst_ThenTheGeneralLabelOfEachTopicSaidWrong()
    {
        var bank = new[] { Q(1, "Past simple"), Q(2, "Wh- questions"), Q(3, "Present simple") };
        var weak = new HashSet<string>(StringComparer.Ordinal) { CatalogKey("Present simple") };

        var focus = SelfStudyAiTrigger.FocusLabels(bank, weak, ["grammar.past", "grammar.questions"]);

        Assert.Equal(["Present simple", "Past tenses", "Questions and short answers"], focus);
    }

    [Fact]
    public void FocusLabels_ATopicAlreadyAmongTheWeakPoints_IsNamedOnce()
    {
        var focus = SelfStudyAiTrigger.FocusLabels([Q(1, "Past tenses")], new HashSet<string>(StringComparer.Ordinal) { CatalogKey("Past tenses") },
            ["grammar.past"]);

        Assert.Equal(["Past tenses"], focus);
    }

    // A job keeps the focus it was queued with; the writer is told only the focus labels it is also offered.
    [Fact]
    public void FocusOf_KeepsTheFocusLabelsTheWriterIsOffered_InOrder()
    {
        var offered = new[] { "Present simple", "Past simple", "Past tenses", "Questions and short answers" };

        Assert.Equal(["Past tenses", "Present simple"],
            SelfStudyAiGate.FocusOf(["Past tenses", "Not offered", "present simple"], offered));
    }
}
