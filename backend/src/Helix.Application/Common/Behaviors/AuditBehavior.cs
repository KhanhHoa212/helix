using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using MediatR;

namespace Helix.Application.Common.Behaviors;

/// <summary>
/// Persists one <see cref="AuditLog"/> row for every validated command that opts in
/// via <see cref="Security.IAuditableCommand"/>. The row is added to the same
/// <see cref="IApplicationDbContext"/> before the handler runs, so it commits
/// atomically in the handler's own <c>SaveChangesAsync</c>: zero extra roundtrips
/// and no new failure modes. Only safe metadata is stored — never request payloads.
/// Registered AFTER <c>ValidationBehavior</c>: malformed requests are rejected
/// before they can pollute the trail (see DependencyInjection).
/// </summary>
public class AuditBehavior<TRequest, TResponse> : IPipelineBehavior<TRequest, TResponse>
    where TRequest : IRequest<TResponse>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly Security.IAuditScope _auditScope;

    public AuditBehavior(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        Security.IAuditScope auditScope)
    {
        _context = context;
        _currentUser = currentUser;
        _auditScope = auditScope;
    }

    public async Task<TResponse> Handle(
        TRequest request,
        RequestHandlerDelegate<TResponse> next,
        CancellationToken cancellationToken)
    {
        if (request is Security.IAuditableCommand auditable)
        {
            var log = new AuditLog
            {
                ActorUserId = long.TryParse(_currentUser.UserId, out var actorId) ? actorId : null,
                // Action is contractually non-null: truncate inline to keep it provably so.
                Action = auditable.AuditAction.Length <= 100
                    ? auditable.AuditAction
                    : auditable.AuditAction[..100],
                EntityType = Truncate(auditable.AuditEntityType, 100),
                EntityId = Truncate(auditable.AuditEntityId, 50),
                Details = Truncate(auditable.AuditDetails, 1000),
                // Server-observed network metadata (BR-06): never taken from request bodies.
                IpAddress = Truncate(_currentUser.IpAddress, 45),
                UserAgent = Truncate(_currentUser.UserAgent, 500),
            };
            _context.AuditLogs.Add(log);
            _auditScope.Current = log;
        }

        return await next(cancellationToken);
    }

    private static string? Truncate(
        [System.Diagnostics.CodeAnalysis.NotNullIfNotNull(nameof(value))] string? value,
        int maxLength) =>
        value is null || value.Length <= maxLength ? value : value[..maxLength];
}
