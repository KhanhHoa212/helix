using Helix.Application.Features.Dashboard.DTOs;
using MediatR;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorLearning;

public record GetCoordinatorLearningQuery : MonitoringScope, IRequest<CoordinatorLearningDto>;
public class GetCoordinatorLearningQueryValidator : MonitoringScopeValidator<GetCoordinatorLearningQuery>;
