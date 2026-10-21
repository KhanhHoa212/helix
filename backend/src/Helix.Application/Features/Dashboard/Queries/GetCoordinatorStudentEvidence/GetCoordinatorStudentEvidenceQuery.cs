using Helix.Application.Features.Dashboard.DTOs;
using MediatR;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorStudentEvidence;

public record GetCoordinatorStudentEvidenceQuery : MonitoringScope, IRequest<CoordinatorStudentEvidenceDto>;
public class GetCoordinatorStudentEvidenceQueryValidator : MonitoringScopeValidator<GetCoordinatorStudentEvidenceQuery>;
