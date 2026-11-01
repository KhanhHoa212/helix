using Helix.Application.Contracts.Persistence;
using MediatR;
namespace Helix.Application.Common.Behaviors;

public interface IMonitoringReadRequest { }
public sealed class MonitoringReadBehavior<TRequest, TResponse>(IApplicationDbContext db) : IPipelineBehavior<TRequest, TResponse>
    where TRequest : IRequest<TResponse>
{
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken ct)
    {
        if (request is not IMonitoringReadRequest) return await next(ct);
        TResponse result = default!;
        await db.ExecuteMonitoringReadAsync(async token => { result = await next(token); }, ct);
        return result;
    }
}
