using System.Text.Json;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// Mission-based calls: a scenario has 3-5 goals and a soft turn limit that depends on the
/// learner's level. Goals are spread over the call: each one opens at its own turn, so the
/// last goal cannot be done (and the call cannot end on goals) before it has opened. The call
/// ends naturally when every goal is done or the limit is reached; "Keep talking" adds turns
/// once, after which only the limit ends the call.
/// </summary>
public static class AiCallPlan
{
    public const int MaxObjectives = 5;

    /// <summary>The last goal opens at about this share of the base turns (B2: turn 11 of 16).</summary>
    private const double LastGoalOpensAt = 0.7;
    public const string NoSpeechTranscript = "[No speech detected]";

    /// <summary>Messages of the call sent with each turn, so the partner remembers what was said.</summary>
    public const int MaxHistoryMessages = 60;

    /// <summary>Younger / lower-level learners tire sooner; B1+ need room to develop ideas.</summary>
    public static int BaseTurnsForLevel(string? cefrLevel) => cefrLevel?.Trim().ToUpperInvariant() switch
    {
        "A1" => 8,
        "A2" => 10,
        "B1" => 14,
        "B2" or "C1" or "C2" => 16,
        _ => 10
    };

    /// <summary>
    /// Guided (beginner) mode: the call is held at A1 (the student's speaking level). Replies then carry
    /// Vietnamese meanings and hints appear sooner.
    /// </summary>
    public static bool IsGuided(string? level) =>
        string.Equals(level?.Trim(), "A1", StringComparison.OrdinalIgnoreCase);

    public static int ExtensionTurns(string? cefrLevel) => (int)Math.Ceiling(BaseTurnsForLevel(cefrLevel) / 2.0);

    public static List<ObjectiveState> ParseObjectives(string? json) =>
        AiPracticeJson.Read<List<ObjectiveState>>(json) ?? [];

    /// <summary>Goals for a report, or null when the call had none (free chat / older sessions).</summary>
    public static IReadOnlyList<AiObjectiveDto>? ObjectiveDtos(string? json)
    {
        var objectives = ParseObjectives(json);
        return objectives.Count == 0 ? null : ToDtos(objectives);
    }

    public static List<AiObjectiveDto> ToDtos(IEnumerable<ObjectiveState> objectives) =>
        objectives.Select(o => new AiObjectiveDto(o.Text, o.Completed, o.UnlockTurn)).ToList();

    public static string? SerializeObjectives(IReadOnlyCollection<ObjectiveState> objectives) =>
        objectives.Count == 0 ? null : JsonSerializer.Serialize(objectives);

    /// <summary>
    /// Cleans the goal texts and spreads their opening turns evenly. <paramref name="baseTurns"/> is
    /// the call's turn budget; 0 (or a single goal) opens everything at turn 1.
    /// </summary>
    public static List<ObjectiveState> CreateObjectives(IEnumerable<string>? texts, int baseTurns = 0)
    {
        var goals = (texts ?? [])
            .Select(t => t?.Trim() ?? string.Empty)
            .Where(t => t.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(MaxObjectives)
            .Select(t => new ObjectiveState { Text = t })
            .ToList();

        for (var i = 0; i < goals.Count; i++)
            goals[i].UnlockTurn = UnlockTurn(i, goals.Count, baseTurns);
        return goals;
    }

    /// <summary>Turn at which goal <paramref name="index"/> (0-based) of <paramref name="count"/> opens.</summary>
    public static int UnlockTurn(int index, int count, int baseTurns)
    {
        if (count <= 1 || baseTurns <= 0)
            return 1;
        var last = Math.Max(count, (int)Math.Round(baseTurns * LastGoalOpensAt));
        return 1 + (int)Math.Round(index * (last - 1) / (double)(count - 1));
    }

    /// <summary>Turns that count toward the limit: silent / unheard turns do not.</summary>
    public static int CountUserTurns(IEnumerable<AiPracticeTurn> turns) =>
        turns.Count(t => t.Role == "user" && !string.Equals(t.Content, NoSpeechTranscript, StringComparison.Ordinal));

    /// <summary>A Vietnamese or mixed turn: it is answered with the English phrase to say but reaches no goal.</summary>
    public static bool IsLanguageBridge(AiTurnFeedbackDto? feedback) =>
        string.Equals(feedback?.DetectedLanguage, "vi", StringComparison.OrdinalIgnoreCase) ||
        string.Equals(feedback?.DetectedLanguage, "mixed", StringComparison.OrdinalIgnoreCase);

    /// <summary>How many of the learner's latest turns in a row were silent or in Vietnamese. Two or more makes the partner ease the next question.</summary>
    public static int StuckTurns(IEnumerable<AiPracticeTurn> turns)
    {
        var stuck = 0;
        foreach (var turn in turns.Where(t => t.Role == "user").Reverse())
        {
            if (turn.Content != NoSpeechTranscript && !IsLanguageBridge(AiPracticeJson.Read<AiTurnFeedbackDto>(turn.FeedbackJson))) break;
            stuck++;
        }
        return stuck;
    }

    public static bool HasEnded(AiPracticeSession session, IReadOnlyCollection<ObjectiveState> objectives, int userTurnCount)
    {
        if (session.MaxUserTurns <= 0)
            return false; // legacy session: no limit
        if (userTurnCount >= session.MaxUserTurns)
            return true;
        return !session.IsExtended && objectives.Count > 0 && objectives.All(o => o.Completed);
    }

    public static AiCallStateDto BuildState(AiPracticeSession session, IReadOnlyCollection<ObjectiveState> objectives, int userTurnCount) =>
        new(
            ToDtos(objectives),
            userTurnCount,
            session.MaxUserTurns,
            session.IsExtended,
            CanExtend: session.MaxUserTurns > 0 && !session.IsExtended && string.Equals(session.Status, "Active", StringComparison.OrdinalIgnoreCase),
            HasEnded: HasEnded(session, objectives, userTurnCount));

    public static AiCallStateDto BuildState(AiPracticeSession session) =>
        BuildState(session, ParseObjectives(session.ObjectivesJson), CountUserTurns(session.Turns));

    /// <summary>
    /// Marks the goals Gemini reported (1-based numbers). Unknown numbers, goals that are already
    /// done and goals that have not opened yet at <paramref name="atTurn"/> are ignored.
    /// Returns how many goals changed.
    /// </summary>
    public static int MarkCompleted(List<ObjectiveState> objectives, IEnumerable<int>? numbers, int atTurn)
    {
        var changed = 0;
        foreach (var number in (numbers ?? []).Distinct())
        {
            var index = number - 1;
            if (index < 0 || index >= objectives.Count || objectives[index].Completed || objectives[index].UnlockTurn > atTurn)
                continue;
            objectives[index].Completed = true;
            objectives[index].CompletedAtTurn = atTurn;
            changed++;
        }
        return changed;
    }

    public sealed class ObjectiveState
    {
        public string Text { get; set; } = string.Empty;
        public bool Completed { get; set; }
        public int? CompletedAtTurn { get; set; }

        /// <summary>First turn at which the AI may steer toward this goal. Older sessions: 1.</summary>
        public int UnlockTurn { get; set; } = 1;
    }
}
