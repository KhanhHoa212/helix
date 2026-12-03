using Helix.Application.Common.Responses;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.ClassAssistant.Queries.GetReportUsers;

/// <summary>What one person used the assistant for. Counts only: never a title, a message or a draft.</summary>
public sealed record ClassAssistantUserUsageDto(
    long UserId,
    string FullName,
    UserRole Role,
    int Conversations,
    int ProgramsCreated,
    int CoursesCreated,
    int ClassesCreated,
    int Turns,
    int FailedTurns,
    int ThumbsUp,
    int ThumbsDown,
    DateTimeOffset LastUsedAt);

public sealed record GetClassAssistantUserUsageQuery(int Days = 30, int PageNumber = 1, int PageSize = 10)
    : IRequest<PagedResponse<ClassAssistantUserUsageDto>>;
