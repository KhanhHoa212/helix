namespace Helix.Infrastructure.Services;

/// <summary>
/// The least thinking a Gemini model accepts. Checked against the API on 2026-12-11: gemini-3.5-flash-lite rejects
/// <c>thinkingBudget: 0</c> with 400 INVALID_ARGUMENT and accepts <c>thinkingLevel: "minimal"</c>; gemini-3.1-flash-lite accepts
/// both; gemini-2.5-flash takes the budget.
/// </summary>
internal static class GeminiThinking
{
    public static object Off(string model) =>
        model.StartsWith("gemini-3", StringComparison.OrdinalIgnoreCase)
            ? new { thinkingLevel = "minimal" }
            : new { thinkingBudget = 0 };
}
