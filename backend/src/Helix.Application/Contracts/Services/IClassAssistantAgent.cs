using System.Text.Json;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Entities;

namespace Helix.Application.Contracts.Services;

public sealed record AssistantAgentMessage(
    string Role, // "user" | "model"
    string Content);

public sealed record AssistantCreatedContext(
    long? ProgramId,
    string? ProgramName,
    long? CourseId,
    string? CourseName,
    long? ClassId,
    string? ClassName,
    string? ClassMentorName,
    int? ClassCapacity,
    int? ClassSessionsCount);

public sealed record AssistantAgentRequest(
    string CoordinatorMessage,
    DateOnly Today,
    string Language,
    ClassAssistantDraft InitialDraft,
    IReadOnlyList<AssistantAgentMessage> History,
    IReadOnlyList<AssistantCourseOption> OpenCourses,
    IReadOnlyList<AssistantProgramOption> OpenPrograms,
    IReadOnlyList<TimetableSlot> Timetable,
    bool TimetableConfigured,
    IAssistantTurnProgress? Progress = null,
    AssistantCreatedContext? RecentlyCreated = null);

public sealed record AssistantAgentExecutionState(
    ClassAssistantDraft CurrentDraft,
    DraftEvaluation? LatestEvaluation,
    bool FinishedConversation,
    bool DraftReset);

/// <summary>
/// Stateful in-memory session executing backend read/validate/draft tools invoked by the Gemini agent during one turn.
/// Never commits academic records directly to PostgreSQL; persistence stays in the caller & confirm transaction.
/// </summary>
public interface IAssistantToolSession
{
    AssistantAgentExecutionState State { get; }

    Task<JsonElement> ExecuteAsync(string toolName, JsonElement args, CancellationToken ct);
}

public sealed record AssistantAgentResult(
    bool Succeeded,
    string? ReplyText,
    ClassAssistantDraft FinalDraft,
    DraftEvaluation? FinalEvaluation,
    bool FinishedConversation,
    bool DraftReset,
    string Model,
    int? InputTokens,
    int? OutputTokens,
    int LatencyMs,
    string? ErrorCode,
    bool DraftChanged = false,
    int? ToolHops = null,
    bool UsedFallbackModel = false,
    IReadOnlyList<string>? ToolsUsed = null);

/// <summary>
/// Conversational Gemini agent using Function Calling to look up school data, validate constraints, and assemble
/// academic drafts interactively with the coordinator.
/// </summary>
public interface IClassAssistantAgent
{
    bool IsConfigured { get; }

    Task<AssistantAgentResult> RunTurnAsync(
        AssistantAgentRequest request,
        IAssistantToolSession session,
        CancellationToken ct);
}
