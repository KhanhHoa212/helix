using MediatR;

namespace Helix.Application.Features.RoleMonitoring.Queries.GetRoleMonitoring;

/// <summary>Read-only status of the functions the signed-in role uses, scoped to its own data. Not audited: it changes nothing.</summary>
public sealed record GetRoleMonitoringQuery : IRequest<RoleMonitoringDto>;
