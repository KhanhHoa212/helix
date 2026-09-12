using Helix.Application.Common.Responses;
using Helix.Application.Features.Programs.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Programs.Queries.GetPrograms;

public record GetProgramsQuery(
    ProgramStatus? Status = null,
    string? SearchTerm = null,
    int PageNumber = 1,
    int PageSize = 20
) : IRequest<PagedResponse<ProgramDto>>;
