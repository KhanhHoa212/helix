using Helix.Application.Features.Classes.DTOs;
using MediatR;

namespace Helix.Application.Features.Classes.Queries.GetAvailableMentors;

public record GetAvailableMentorsQuery(long? ClassId = null) : IRequest<IReadOnlyList<AvailableMentorDto>>;
