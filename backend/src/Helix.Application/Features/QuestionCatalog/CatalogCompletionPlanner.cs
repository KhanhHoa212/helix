using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Enums;

namespace Helix.Application.Features.QuestionCatalog;

public sealed record CatalogCompletionBatch(
    long DocumentId,
    IReadOnlyList<CatalogGenerationSource> Sources,
    IReadOnlyList<CatalogCompletionQuestionInput> Items);

public static class CatalogCompletionPlanner
{
    public const int DefaultMaxItemsPerBatch = 20;

    private static readonly string[] TransientCompletionWarnings =
    [
        "MISSING_SOURCE_ANSWER",
        "EXPLANATION_REVIEW_REQUIRED",
        "AI_SUGGESTED_ANSWER",
        "AI_SUGGESTED_CEFR",
        "SOURCE_KEY_DISAGREES",
        "COMPLETION_FAILED"
    ];

    public static string ItemKey(string proposalId, int questionIndex) => $"{proposalId}#{questionIndex}";

    public static string? NormalizeCefr(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var trimmed = value.Trim();
        return CatalogDocumentJobs.Levels.FirstOrDefault(
            level => string.Equals(level, trimmed, StringComparison.OrdinalIgnoreCase));
    }

    public static bool QuestionNeedsCompletion(CatalogQuestionInput question) =>
        !question.Options.Any(o => o.IsCorrect)
        || string.IsNullOrWhiteSpace(question.Explanation.Rationale)
        || string.IsNullOrWhiteSpace(question.TargetCefr);

    public static bool AnyNeedsCompletion(IEnumerable<CatalogStoredProposal> proposals) =>
        proposals.Any(stored =>
            !stored.Discarded
            && stored.SavedEntryId is null
            && Questions(stored.Proposal).Any(QuestionNeedsCompletion));

    public static IReadOnlyList<CatalogCompletionBatch> SelectBatches(
        IReadOnlyList<CatalogStoredProposal> proposals,
        IReadOnlyDictionary<long, long> segmentToDocumentId,
        IReadOnlyDictionary<long, IReadOnlyList<CatalogGenerationSource>> sourcesByDocumentId,
        int maxItemsPerBatch = DefaultMaxItemsPerBatch)
    {
        if (maxItemsPerBatch <= 0) throw new ArgumentOutOfRangeException(nameof(maxItemsPerBatch));
        var fallbackDocId = sourcesByDocumentId.Keys.FirstOrDefault();
        var byDocument = new Dictionary<long, List<CatalogCompletionQuestionInput>>();
        var documentOrder = new List<long>();

        foreach (var stored in proposals)
        {
            if (stored.Discarded || stored.SavedEntryId is not null) continue;

            var docId = ResolveDocumentId(stored.Proposal, segmentToDocumentId, fallbackDocId);
            if (!sourcesByDocumentId.ContainsKey(docId) && sourcesByDocumentId.Count > 0)
                docId = fallbackDocId;

            var stimulusText = stored.Proposal.Set?.Stimulus.Text ?? stored.Proposal.Set?.Stimulus.Transcript;
            var questions = Questions(stored.Proposal);
            for (var index = 0; index < questions.Length; index++)
            {
                var q = questions[index];
                var hasAnswer = q.Options.Any(o => o.IsCorrect);
                var needsAnswer = !hasAnswer;
                var needsExplanation = string.IsNullOrWhiteSpace(q.Explanation.Rationale);
                var needsCefr = string.IsNullOrWhiteSpace(q.TargetCefr);
                if (!needsAnswer && !needsExplanation && !needsCefr) continue;

                if (!byDocument.TryGetValue(docId, out var list))
                {
                    list = [];
                    byDocument[docId] = list;
                    documentOrder.Add(docId);
                }

                list.Add(new CatalogCompletionQuestionInput(
                    ItemKey(stored.Proposal.Id, index),
                    q.SkillCode,
                    q.Type.ToString(),
                    q.Prompt,
                    q.Options,
                    hasAnswer ? q.Options.Where(o => o.IsCorrect).Select(o => o.OptionKey).ToArray() : null,
                    stimulusText,
                    new CatalogCompletionQuestionNeeds(needsAnswer, needsExplanation, needsCefr)));
            }
        }

        var batches = new List<CatalogCompletionBatch>();
        foreach (var docId in documentOrder)
        {
            var docSources = sourcesByDocumentId.GetValueOrDefault(docId) ?? [];
            foreach (var chunk in byDocument[docId].Chunk(maxItemsPerBatch))
            {
                batches.Add(new CatalogCompletionBatch(docId, docSources, chunk));
            }
        }
        return batches;
    }

    public static CatalogStoredProposal ApplyResults(
        CatalogStoredProposal stored,
        IReadOnlyDictionary<string, CatalogCompletionItemResult> completedByItemKey,
        IReadOnlySet<string>? failedItemKeys = null,
        IReadOnlySet<string>? allowedLevels = null)
    {
        if (stored.Discarded || stored.SavedEntryId is not null) return stored;

        var proposal = stored.Proposal;
        var existingNotes = (proposal.Completion ?? [])
            .ToDictionary(n => n.QuestionIndex);
        var updatedNotes = new Dictionary<int, CatalogCompletionNote>(existingNotes);
        var anyQuestionFailed = false;

        CatalogQuestionInput ApplyToQuestion(CatalogQuestionInput q, int questionIndex)
        {
            var key = ItemKey(proposal.Id, questionIndex);
            if (failedItemKeys?.Contains(key) == true)
            {
                anyQuestionFailed = true;
                return q;
            }
            if (!completedByItemKey.TryGetValue(key, out var item))
                return q;

            var hasSourceAnswer = q.Options.Any(o => o.IsCorrect);
            var validOptionKeys = q.Options
                .Select(o => o.OptionKey.Trim())
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            var normalizedAiKeys = (item.IndependentAnswerKeys ?? [])
                .Select(k => k?.Trim() ?? "")
                .Where(k => k.Length > 0)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToArray();

            if (normalizedAiKeys.Length > 0)
            {
                var allExist = normalizedAiKeys.All(validOptionKeys.Contains);
                var validCount = q.Type == QuestionType.SingleChoice
                    ? normalizedAiKeys.Length == 1
                    : normalizedAiKeys.Length >= 1;
                if (!allExist || !validCount)
                    return q;
            }

            if (!hasSourceAnswer && item.Confident && normalizedAiKeys.Length == 0)
                return q;

            var filled = new HashSet<string>(
                existingNotes.TryGetValue(questionIndex, out var prevNote) ? prevNote.FilledFields : [],
                StringComparer.Ordinal);
            var nextOptions = q.Options;
            var nextExplanation = q.Explanation;
            var nextCefr = q.TargetCefr;
            var sourceKeyDisagrees = false;
            string[]? noteAiKeys = null;
            string? noteRationale = null;

            if (hasSourceAnswer)
            {
                if (normalizedAiKeys.Length > 0)
                {
                    var sourceKeys = q.Options
                        .Where(o => o.IsCorrect)
                        .Select(o => o.OptionKey.Trim())
                        .ToHashSet(StringComparer.OrdinalIgnoreCase);
                    var aiKeysSet = normalizedAiKeys.ToHashSet(StringComparer.OrdinalIgnoreCase);
                    var agrees = sourceKeys.Count == aiKeysSet.Count && sourceKeys.All(aiKeysSet.Contains);

                    if (agrees)
                    {
                        if (string.IsNullOrWhiteSpace(q.Explanation.Rationale)
                            && !string.IsNullOrWhiteSpace(item.ExplanationVi))
                        {
                            nextExplanation = q.Explanation with { Rationale = item.ExplanationVi.Trim() };
                            filled.Add("explanation");
                        }
                    }
                    else
                    {
                        sourceKeyDisagrees = true;
                        noteAiKeys = normalizedAiKeys
                            .Select(k => q.Options.First(o => string.Equals(o.OptionKey.Trim(), k, StringComparison.OrdinalIgnoreCase)).OptionKey)
                            .ToArray();
                        noteRationale = string.IsNullOrWhiteSpace(item.Rationale)
                            ? item.ExplanationVi?.Trim()
                            : item.Rationale.Trim();
                    }
                }
            }
            else if (item.Confident && normalizedAiKeys.Length > 0)
            {
                var aiKeysSet = normalizedAiKeys.ToHashSet(StringComparer.OrdinalIgnoreCase);
                nextOptions = q.Options
                    .Select(o => o with { IsCorrect = aiKeysSet.Contains(o.OptionKey.Trim()) })
                    .ToArray();
                filled.Add("answer");
                noteAiKeys = nextOptions.Where(o => o.IsCorrect).Select(o => o.OptionKey).ToArray();

                if (string.IsNullOrWhiteSpace(q.Explanation.Rationale)
                    && !string.IsNullOrWhiteSpace(item.ExplanationVi))
                {
                    nextExplanation = q.Explanation with { Rationale = item.ExplanationVi.Trim() };
                    filled.Add("explanation");
                }
            }

            if (string.IsNullOrWhiteSpace(nextCefr))
            {
                var normalizedCefr = NormalizeCefr(item.SuggestedCefr);
                // The Coordinator's level selection still applies when AI is not classifying freely.
                if (normalizedCefr is not null && (allowedLevels is null || allowedLevels.Contains(normalizedCefr)))
                {
                    nextCefr = normalizedCefr;
                    filled.Add("cefr");
                }
            }

            if (filled.Count > 0 || sourceKeyDisagrees)
            {
                var orderedFilled = new[] { "answer", "explanation", "cefr" }
                    .Where(filled.Contains)
                    .ToArray();
                updatedNotes[questionIndex] = new CatalogCompletionNote(
                    questionIndex,
                    orderedFilled,
                    sourceKeyDisagrees,
                    noteAiKeys ?? prevNote?.AiAnswerKeys,
                    noteRationale ?? prevNote?.Rationale);
            }

            return q with
            {
                Options = nextOptions,
                Explanation = nextExplanation,
                TargetCefr = nextCefr
            };
        }

        CatalogGeneratedProposal updatedProposal;
        if (proposal.Question is not null)
        {
            updatedProposal = proposal with { Question = ApplyToQuestion(proposal.Question, 0) };
        }
        else if (proposal.Set is not null)
        {
            var nextQuestions = proposal.Set.Questions
                .Select(ApplyToQuestion)
                .ToArray();
            updatedProposal = proposal with
            {
                Set = proposal.Set with { Questions = nextQuestions }
            };
        }
        else
        {
            return stored;
        }

        var finalNotes = updatedNotes.Values
            .OrderBy(n => n.QuestionIndex)
            .ToArray();
        var recomputedQuestions = Questions(updatedProposal);
        var warnings = RebuildWarnings(updatedProposal.Warnings, recomputedQuestions, finalNotes, anyQuestionFailed);

        return stored with
        {
            Proposal = updatedProposal with
            {
                Warnings = warnings,
                Completion = finalNotes.Length > 0 ? finalNotes : null
            }
        };
    }

    private static string[] RebuildWarnings(
        IReadOnlyList<string> existingWarnings,
        CatalogQuestionInput[] questions,
        CatalogCompletionNote[] notes,
        bool anyQuestionFailed)
    {
        var preserved = existingWarnings
            .Where(w => !TransientCompletionWarnings.Contains(w, StringComparer.Ordinal))
            .ToList();

        void AddUnique(string code)
        {
            if (!preserved.Contains(code, StringComparer.Ordinal))
                preserved.Add(code);
        }

        if (questions.Any(q => !q.Options.Any(o => o.IsCorrect)))
            AddUnique("MISSING_SOURCE_ANSWER");
        if (questions.Any(q => string.IsNullOrWhiteSpace(q.Explanation.Rationale)))
            AddUnique("EXPLANATION_REVIEW_REQUIRED");
        if (notes.Any(n => n.SourceKeyDisagrees))
            AddUnique("SOURCE_KEY_DISAGREES");
        if (notes.Any(n => n.FilledFields.Contains("answer", StringComparer.Ordinal)))
            AddUnique("AI_SUGGESTED_ANSWER");
        if (notes.Any(n => n.FilledFields.Contains("cefr", StringComparer.Ordinal)))
            AddUnique("AI_SUGGESTED_CEFR");
        if (anyQuestionFailed)
            AddUnique("COMPLETION_FAILED");

        return preserved.ToArray();
    }

    private static CatalogQuestionInput[] Questions(CatalogGeneratedProposal proposal) =>
        proposal.Question is not null ? [proposal.Question] : proposal.Set?.Questions ?? [];

    private static long ResolveDocumentId(
        CatalogGeneratedProposal proposal,
        IReadOnlyDictionary<long, long> segmentToDocumentId,
        long fallbackDocId)
    {
        foreach (var reference in proposal.References)
        {
            if (segmentToDocumentId.TryGetValue(reference.SegmentId, out var docId))
                return docId;
        }
        return fallbackDocId;
    }
}

