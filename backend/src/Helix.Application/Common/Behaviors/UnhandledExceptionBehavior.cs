using MediatR;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Common.Behaviors;

public class UnhandledExceptionBehavior<TRequest, TResponse> : IPipelineBehavior<TRequest, TResponse>
    where TRequest : IRequest<TResponse>
{
    private readonly ILogger<UnhandledExceptionBehavior<TRequest, TResponse>> _logger;

    public UnhandledExceptionBehavior(ILogger<UnhandledExceptionBehavior<TRequest, TResponse>> logger)
    {
        _logger = logger;
    }

    public async Task<TResponse> Handle(
        TRequest request,
        RequestHandlerDelegate<TResponse> next,
        CancellationToken cancellationToken)
    {
        try
        {
            return await next(cancellationToken);
        }
        catch (Exception ex)
        {
            var requestName = typeof(TRequest).Name;

            // Request objects may contain credentials, refresh tokens, signed URLs, or
            // user-provided private content. Log only the request type here; correlation
            // and HTTP metadata are supplied by the API request logging middleware.
            _logger.LogError(ex, "Unhandled Exception for Request {RequestName}", requestName);

            throw;
        }
    }
}
