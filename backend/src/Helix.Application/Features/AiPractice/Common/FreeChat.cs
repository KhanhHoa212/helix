namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// Free chat: the learner just talks to the AI about anything. There is no topic, no goals and no turn limit, and the
/// call is never ended by the partner: only the learner ends it. It is practice without pressure, so it is not scored,
/// earns no pond coins and never moves the learner's speaking level (that is decided by the structured topic calls);
/// the mistakes it finds still go to the learner's memory so they can be practised later.
/// A free chat is an ordinary session whose <c>ScenarioId</c> is <see cref="ScenarioId"/>: the server alone decides
/// what that means, so a request cannot give it goals or a limit.
/// </summary>
public static class FreeChat
{
    public const string ScenarioId = "free-chat";

    /// <summary>The partner's name, also shown by the frontend (data/scenarios.ts, FREE_CHAT_SCENARIO).</summary>
    public const string PartnerName = "Maya";

    /// <summary>A free chat can run long and has no goals to keep it short, so the partner is sent more of it.</summary>
    public const int MaxHistoryMessages = 160;

    public static bool Is(string? scenarioId) =>
        string.Equals(scenarioId?.Trim(), ScenarioId, StringComparison.OrdinalIgnoreCase);
}
