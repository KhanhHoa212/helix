using Helix.Application.Common.Responses;
using Helix.Application.Features.Sessions.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Sessions.Queries.GetSessions;

public record GetSessionsQuery(
    long? ClassId = null,
    long? CourseId = null,
    long? ProgramId = null,
    long? MentorId = null,
    DateOnly? FromDate = null,
    DateOnly? ToDate = null,
    SessionStatus? Status = null,
    int PageNumber = 1,
    int PageSize = 20,
    bool NotStartedOnly = false,
    bool NotEndedOnly = false,
    bool ExcludeCancelled = false) : IRequest<PagedResponse<SessionDto>>;
