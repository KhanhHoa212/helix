using MediatR;

namespace Helix.Application.Features.SystemMonitoring.Queries.GetSystemMonitoring;

/// <summary>Read-only system health for administrators. Not audited: it changes nothing.</summary>
public sealed record GetSystemMonitoringQuery : IRequest<SystemMonitoringDto>;
