using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using System.Text.Json;
using Helix.Domain.Enums;
using Helix.Infrastructure.Services;

namespace Helix.UnitTests.Features.Assessments;

// Real model output often breaks the wrapper rules in harmless ways: a Reading cloze classed as Grammar, a made-up
// stimulus kind, a null explanation when the source has no key. Those are repaired. Evidence, options, verbatim copying
// and the selected skills stay strict, and every remaining rejection names its own reason instead of one "invalid".
public sealed class CatalogProposalNormalizationTests
{
    private const string Passage = "Throughout the world people greet each other in different ways. A handshake is the (28) form of welcoming.";

    private static readonly CatalogLookupDto Lookups = new([
        new(6, "Grammar", "Grammar", "SingleQuestion"),
        new(5, "Vocabulary", "Vocabulary", "SingleQuestion"),
        new(3, "Reading", "Reading", "StimulusSet"),
        new(4, "Listening", "Listening", "StimulusSet")]);

    private static readonly CatalogGenerationSource[] Sources =
        [new(1, 10, "Page 1", Passage + "\nQuestion 28: A. common B. rare")];

    private static CatalogDocumentSettings Settings(params string[] skills) =>
        new("ExtractQuestions", [10], skills.Length == 0 ? ["Reading"] : skills, ["A2"], 10, "", false, "test");

    private static CatalogQuestionInput Question(string skill = "Reading", int skillId = 3) => new()
    {
        SkillCode = skill, SkillAreaId = skillId, Type = QuestionType.SingleChoice, Prompt = "Question 28:", TargetCefr = "A2",
        Options = [new("A", "common", 0, false), new("B", "rare", 1, false)], Explanation = new("")
    };

    private static CatalogGeneratedProposal Cloze(Func<CatalogSetInput, CatalogSetInput>? edit = null)
    {
        var set = new CatalogSetInput
        {
            Title = "Greetings", SkillCode = "Reading", SkillAreaId = 3,
            Stimulus = new("Reading", "Greetings", Passage, null, null, null, 0),
            Questions = [Question()]
        };
        return new("p1", "questionSet", null, edit?.Invoke(set) ?? set, [new(1, "Throughout the world")], []);
    }

    private static CatalogGeneratedProposal Normalize(CatalogGeneratedProposal p) => RunCatalogDocumentJobHandler.NormalizeProposal(p, Lookups);

    private static string? Check(CatalogGeneratedProposal p, params string[] skills) =>
        RunCatalogDocumentJobHandler.ProposalRejection(Normalize(p), Settings(skills), Sources, Lookups);

    private static CatalogQuestionInput[] Each(CatalogSetInput set, Func<CatalogQuestionInput, CatalogQuestionInput> change) =>
        set.Questions.Select(change).ToArray();

    [Fact]
    public void WellFormedReadingCloze_IsAccepted() => Assert.Null(Check(Cloze()));

    [Theory]
    [InlineData("stimulus-kind-is-made-up")]
    [InlineData("stimulus-kind-is-lowercase")]
    [InlineData("whole-set-classed-as-grammar")]
    [InlineData("questions-classed-as-grammar")]
    [InlineData("explanation-is-null")]
    [InlineData("rationale-is-null")]
    [InlineData("warnings-are-null")]
    [InlineData("identifiers-are-invented")]
    [InlineData("audio-key-is-invented")]
    [InlineData("entry-kind-label-is-wrong")]
    public void HarmlessDeviations_AreRepairedAndAccepted(string deviation)
    {
        var raw = deviation switch
        {
            "stimulus-kind-is-made-up" => Cloze(s => s with { Stimulus = s.Stimulus with { Kind = "Passage" } }),
            "stimulus-kind-is-lowercase" => Cloze(s => s with { Stimulus = s.Stimulus with { Kind = "reading" } }),
            "whole-set-classed-as-grammar" => Cloze(s => s with
            {
                SkillCode = "Grammar", SkillAreaId = 6,
                Questions = Each(s, q => q with { SkillCode = "Grammar", SkillAreaId = 6 })
            }),
            "questions-classed-as-grammar" => Cloze(s => s with { Questions = Each(s, q => q with { SkillCode = "Grammar", SkillAreaId = 6 }) }),
            "explanation-is-null" => Cloze(s => s with { Questions = Each(s, q => q with { Explanation = null! }) }),
            "rationale-is-null" => Cloze(s => s with { Questions = Each(s, q => q with { Explanation = new CatalogExplanation(null!) }) }),
            "warnings-are-null" => Cloze() with { Warnings = null! },
            "identifiers-are-invented" => Cloze(s => s with { Id = 5, SupersedesVersionId = 6, Questions = Each(s, q => q with { Id = 77, SupersedesVersionId = 78 }) }),
            "audio-key-is-invented" => Cloze(s => s with { Stimulus = s.Stimulus with { AudioStorageKey = "invented/key.mp3" } }),
            "entry-kind-label-is-wrong" => Cloze() with { EntryKind = "set" },
            _ => throw new ArgumentOutOfRangeException(nameof(deviation))
        };

        var repaired = Normalize(raw);

        Assert.Null(Check(raw));
        Assert.Equal("questionSet", repaired.EntryKind);
        Assert.NotNull(repaired.Warnings);
        Assert.Equal("Reading", repaired.Set!.SkillCode);
        Assert.Equal(3, repaired.Set.SkillAreaId);
        Assert.Equal("Reading", repaired.Set.Stimulus.Kind);
        Assert.Null(repaired.Set.Stimulus.AudioStorageKey);
        Assert.Null(repaired.Set.Id);
        Assert.All(repaired.Set.Questions, q =>
        {
            Assert.Equal("Reading", q.SkillCode);
            Assert.Equal(3, q.SkillAreaId);
            Assert.Null(q.Id);
            Assert.Null(q.SupersedesVersionId);
            Assert.NotNull(q.Explanation);
            Assert.NotNull(q.Explanation.Rationale);
        });
    }

    [Fact]
    public void SetWithOnlyATranscript_BecomesAListeningSet()
    {
        var raw = Cloze(s => s with
        {
            SkillCode = "Grammar", SkillAreaId = 6,
            Stimulus = new("Audio", "Greetings", null, null, "A short dialogue.", null, 2),
            Questions = Each(s, q => q with { SkillCode = "Reading", SkillAreaId = 3 })
        });

        var repaired = Normalize(raw);

        Assert.Equal("Listening", repaired.Set!.SkillCode);
        Assert.Equal(4, repaired.Set.SkillAreaId);
        Assert.Equal("Listening", repaired.Set.Stimulus.Kind);
        Assert.All(repaired.Set.Questions, q => Assert.Equal("Listening", q.SkillCode));
    }

    [Fact]
    public void StandaloneQuestion_WithAWrongSkillAreaId_IsStillRejectedAsSkillInvalid()
    {
        var question = Question("Grammar", 42) with { Prompt = "Throughout the world people greet each other in different ways." };
        var raw = new CatalogGeneratedProposal("p1", "question", question, null, [new(1, "Throughout the world")], []);

        Assert.Equal(42, Normalize(raw).Question!.SkillAreaId); // a named skill's id is never guessed for the model
        Assert.Equal("SKILL_INVALID", Check(raw, "Grammar"));
    }

    [Fact]
    public void SetWhoseOwnSkillIsRight_ButWhoseIdIsWrong_IsStillRejectedAsSkillInvalid() =>
        Assert.Equal("SKILL_INVALID", Check(Cloze(s => s with { SkillAreaId = 99 })));

    [Theory]
    [InlineData("no-references", "SHAPE_NO_EVIDENCE")]
    [InlineData("null-references", "SHAPE_NO_EVIDENCE")]
    [InlineData("blank-quotation", "SHAPE_NO_EVIDENCE")]
    [InlineData("question-and-set-together", "SHAPE_ENTRY")]
    [InlineData("standalone-reading-question", "SHAPE_ENTRY")]
    [InlineData("set-without-questions", "SHAPE_ENTRY")]
    [InlineData("set-without-title", "SHAPE_SET")]
    [InlineData("set-without-passage-or-skill", "SHAPE_SET")]
    [InlineData("set-without-stimulus", "SHAPE_SET")]
    [InlineData("null-question-in-set", "SHAPE_QUESTION")]
    [InlineData("rationale-too-long", "SHAPE_QUESTION")]
    [InlineData("options-are-missing", "OPTIONS_INVALID")]
    [InlineData("quotation-not-in-source", "QUOTE_NOT_IN_SOURCE")]
    [InlineData("prompt-not-copied", "NOT_VERBATIM")]
    public void RealProblems_AreStillRejected_WithTheirOwnReason(string problem, string expected)
    {
        var raw = problem switch
        {
            "no-references" => Cloze() with { References = [] },
            "null-references" => Cloze() with { References = null! },
            "blank-quotation" => Cloze() with { References = [new(1, "  ")] },
            "question-and-set-together" => Cloze() with { Question = Question() },
            "standalone-reading-question" => new CatalogGeneratedProposal("p1", "question", Question(), null, [new(1, "Throughout the world")], []),
            "set-without-questions" => Cloze(s => s with { Questions = [] }),
            "set-without-title" => Cloze(s => s with { Title = null! }),
            "set-without-passage-or-skill" => Cloze(s => s with
            {
                SkillCode = "Grammar", Stimulus = new("Passage", "Greetings", null, null, null, null, 0)
            }),
            "set-without-stimulus" => Cloze(s => s with { Stimulus = null! }),
            "null-question-in-set" => Cloze(s => s with { Questions = [null!] }),
            "rationale-too-long" => Cloze(s => s with { Questions = Each(s, q => q with { Explanation = new CatalogExplanation(new string('x', 20001)) }) }),
            "options-are-missing" => Cloze(s => s with { Questions = Each(s, q => q with { Options = null! }) }),
            "quotation-not-in-source" => Cloze() with { References = [new(1, "A sentence the document never contains")] },
            "prompt-not-copied" => Cloze(s => s with { Questions = Each(s, q => q with { Prompt = "A question the document never contains" }) }),
            _ => throw new ArgumentOutOfRangeException(nameof(problem))
        };

        Assert.Equal(expected, Check(raw));
    }

    [Fact]
    public void RawGeminiJson_WithAnOffSpecWrapper_IsReadAndRepairedIntoAnAcceptedSet()
    {
        // A cloze passage as a model may really send it: classed as Grammar, a made-up stimulus kind, a null rationale
        // (the source has no key) and no "warnings" key at all.
        var json = """
        [{
          "id": "p1", "entryKind": "questionSet", "question": null,
          "set": {
            "title": "Greetings", "skillCode": "Grammar", "skillAreaId": 6,
            "stimulus": { "kind": "Passage", "title": "Greetings", "text": "Throughout the world people greet each other in different ways. A handshake is the (28) form of welcoming.",
                          "audioStorageKey": null, "transcript": null, "durationSeconds": null, "allowedPlays": 2 },
            "questions": [{
              "skillCode": "Grammar", "skillAreaId": 6, "type": "SingleChoice", "prompt": "Question 28:", "maxPoints": 1,
              "targetCefr": "A2", "detailLabel": null,
              "options": [ { "optionKey": "A", "content": "common", "displayOrder": 0, "isCorrect": false },
                           { "optionKey": "B", "content": "rare", "displayOrder": 1, "isCorrect": false } ],
              "explanation": { "rationale": null }
            }]
          },
          "references": [ { "segmentId": 1, "quote": "Throughout the world" } ],
          "answerEvidenceQuote": null
        }]
        """;

        var proposal = Assert.Single(JsonSerializer.Deserialize<CatalogGeneratedProposal[]>(json, GeminiCatalogQuestionGenerator.Json)!);

        Assert.Null(proposal.Warnings); // the key was absent
        Assert.Null(Check(proposal));
        var repaired = Normalize(proposal);
        Assert.Equal("Reading", repaired.Set!.SkillCode);
        Assert.Equal(3, repaired.Set.SkillAreaId);
        Assert.Equal("Reading", repaired.Set.Stimulus.Kind);
        Assert.Equal("", repaired.Set.Questions[0].Explanation.Rationale);
    }

    [Fact]
    public void SelectedSkills_StayStrict_SoAReadingSetIsRejectedWhenOnlyGrammarWasChosen() =>
        Assert.Equal("SKILL_NOT_SELECTED", Check(Cloze(), "Grammar"));
}
