using Helix.Application.Features.Classes.DTOs;
using MediatR;

namespace Helix.Application.Features.Classes.Queries.GetClassDetail;

public record GetClassDetailQuery(long Id) : IRequest<ClassDetailDto>;
