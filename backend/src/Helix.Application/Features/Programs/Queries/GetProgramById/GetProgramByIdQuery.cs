using Helix.Application.Features.Programs.DTOs;
using MediatR;

namespace Helix.Application.Features.Programs.Queries.GetProgramById;

public record GetProgramByIdQuery(long Id) : IRequest<ProgramDetailDto>;
