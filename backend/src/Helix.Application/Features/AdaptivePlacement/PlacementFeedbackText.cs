using System.Text.RegularExpressions;

namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>
/// Keeps question ids out of the text a learner reads. The summary prompt needs an itemId to ground each
/// example, but the id belongs only in the structured <c>Evidence</c> entries; a model that writes it into a
/// sentence ("(itemId 101, itemId 103)") shows the learner an internal number. This removes such references from
/// every visible string, both when a summary is saved and when an already-saved one is read.
/// </summary>
public static class PlacementFeedbackText
{
    private const string Reference = @"item\s*-?\s*ids?\s*[:#]?\s*\d+";
    private const string More = @"(?:\s*(?:,|;|and|&|và)\s*(?:" + Reference + @"|\d+))*";
    private const RegexOptions Options = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;

    private static readonly Regex Bracketed = new(@"\s*[\(\[]\s*" + Reference + More + @"\s*[\)\]]", Options);
    private static readonly Regex Bare = new(@"\s*\b" + Reference + More, Options);
    private static readonly Regex SpaceBeforePunctuation = new(@"\s+([.,;:!?])", RegexOptions.CultureInvariant);
    private static readonly Regex RepeatedSpaces = new(@"[ \t]{2,}", RegexOptions.CultureInvariant);

    public static string StripItemReferences(string text)
    {
        if (string.IsNullOrEmpty(text)) return text;
        var cleaned = Bare.Replace(Bracketed.Replace(text, ""), "");
        if (cleaned == text) return text;
        cleaned = SpaceBeforePunctuation.Replace(cleaned, "$1");
        return RepeatedSpaces.Replace(cleaned, " ").Trim();
    }

    /// <summary>
    /// Adds the graded facts to each example: the skill, whether the answer was right, the question, what the student
    /// chose and the correct answer. They come from the stored review, not from the model.
    /// </summary>
    public static PlacementFeedbackContent Enrich(PlacementFeedbackContent content, IReadOnlyList<PlacementReviewItem> review)
    {
        var byId = review.GroupBy(q => q.ItemId).ToDictionary(g => g.Key, g => g.First());
        string Answer(PlacementReviewItem q, string[] keys) => string.Join(" / ", keys.Select(k =>
            q.Options.FirstOrDefault(o => o.OptionKey == k)?.Content ?? k));
        return content with
        {
            Evidence = content.Evidence.Select(e =>
            {
                if (!byId.TryGetValue(e.ItemId, out var q) || q.Earned is null) return e;
                var question = Features.QuestionCatalog.CatalogPromptText.StripQuestionNumber(q.Prompt).Trim();
                return e with
                {
                    SkillCode = q.SkillCode,
                    Correct = q.Earned >= q.Maximum,
                    Question = question.Length > 220 ? question[..220].TrimEnd() + "…" : question,
                    YourAnswer = Answer(q, q.SelectedKeys),
                    CorrectAnswer = Answer(q, q.CorrectKeys),
                };
            }).ToArray()
        };
    }

    public static PlacementFeedbackContent Clean(PlacementFeedbackContent content) => content with
    {
        Summary = StripItemReferences(content.Summary),
        Strengths = content.Strengths.Select(StripItemReferences).ToArray(),
        PracticeSuggestions = content.PracticeSuggestions.Select(StripItemReferences).ToArray(),
        Evidence = content.Evidence.Select(e => e with { Observation = StripItemReferences(e.Observation) }).ToArray(),
    };
}
