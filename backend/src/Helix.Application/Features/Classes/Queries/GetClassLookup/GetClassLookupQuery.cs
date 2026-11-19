using Helix.Application.Features.Classes.DTOs;
using MediatR;

namespace Helix.Application.Features.Classes.Queries.GetClassLookup;

/// <summary>
/// Program → Course → Class lookup used by admin admission flows.
/// Only open or upcoming classes (Vietnam-local date) are returned.
/// </summary>
public sealed record GetClassLookupQuery : IRequest<IReadOnlyList<ClassLookupProgramDto>>;
