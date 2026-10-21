using Helix.Application.Common.Responses;
using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Classes.Queries.GetClasses;

public record GetClassesQuery(
    long? CourseId = null,
    long? ProgramId = null,
    long? MentorId = null,
    ClassStatus? Status = null,
    string? SearchTerm = null,
    int PageNumber = 1,
    int PageSize = 20,
    ClassSetupIssueFilter? SetupIssue = null
) : IRequest<PagedResponse<ClassDto>>;
