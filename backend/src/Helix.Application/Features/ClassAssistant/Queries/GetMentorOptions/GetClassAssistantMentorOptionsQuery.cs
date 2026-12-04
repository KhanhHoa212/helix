using MediatR;

namespace Helix.Application.Features.ClassAssistant.Queries.GetMentorOptions;

/// <summary>One mentor in the search of the review card. <see cref="Conflict"/> is a short text, null when available.</summary>
public sealed record ClassAssistantMentorOptionDto(long Id, string FullName, bool Available, string? Conflict, int ActiveClassCount);

/// <summary>
/// Active mentors matching <see cref="Search"/> (everyone when empty), with whether each can teach the class the current
/// draft plans. A bounded lookup (at most 20), so it is not paged.
/// </summary>
public sealed record GetClassAssistantMentorOptionsQuery(long Id, string? Search = null, string Language = "vi")
    : IRequest<IReadOnlyList<ClassAssistantMentorOptionDto>>;
