using MediatR;

namespace Helix.Application.Features.ClassAssistant.Queries.GetStats;

public sealed record ClassAssistantStatsDto(
    int Days,
    int Conversations,
    int ClassesCreated,
    double CompletionRate,
    double? AverageResponseSeconds,
    int AiErrors,
    long InputTokens,
    long OutputTokens,
    int ThumbsUp,
    int ThumbsDown,
    double? PositiveRate,
    int ProgramsCreated = 0,
    int CoursesCreated = 0);

public sealed record GetClassAssistantStatsQuery(int Days = 30) : IRequest<ClassAssistantStatsDto>;
