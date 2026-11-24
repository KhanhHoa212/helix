using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using MediatR;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

/// <summary>
/// In-memory <see cref="IStudentAiContextCache"/>: one shared load per (student, call), kept for
/// <see cref="CacheDuration"/>. Each load runs in its own DI scope (own DbContext), detached from the
/// request that triggered it, so it may outlive that request. In memory, like the turn lock: the API
/// runs as one instance.
/// </summary>
public sealed class StudentAiContextCache(
    IMemoryCache cache,
    IServiceScopeFactory scopes,
    ILogger<StudentAiContextCache> logger) : IStudentAiContextCache
{
    /// <summary>The student's context barely changes during one call; reload it at most this often.</summary>
    internal static readonly TimeSpan CacheDuration = TimeSpan.FromMinutes(20);

    private readonly object _gate = new();

    public void Prefetch(long studentId, long sessionId)
    {
        var load = GetOrStart(studentId, sessionId);
        // Nobody may await a prefetch (the call is left before the first turn): observe its failure here.
        _ = load.ContinueWith(
            static t => _ = t.Exception,
            CancellationToken.None,
            TaskContinuationOptions.OnlyOnFaulted | TaskContinuationOptions.ExecuteSynchronously,
            TaskScheduler.Default);
    }

    public Task<StudentAiContextSummaryDto> GetAsync(long studentId, long sessionId, CancellationToken cancellationToken) =>
        // The load itself is shared and keeps running if this caller gives up.
        GetOrStart(studentId, sessionId).WaitAsync(cancellationToken);

    private Task<StudentAiContextSummaryDto> GetOrStart(long studentId, long sessionId)
    {
        var key = CacheKey(studentId, sessionId);
        lock (_gate)
        {
            if (cache.TryGetValue(key, out Task<StudentAiContextSummaryDto>? existing)
                && existing is { IsFaulted: false, IsCanceled: false })
            {
                return existing;
            }

            Task<StudentAiContextSummaryDto> load;
            // Not flowing the request's execution context keeps the background load away from the
            // request's HttpContext, which ASP.NET reuses once the request ends.
            using (ExecutionContext.SuppressFlow())
            {
                load = Task.Run(() => LoadAsync(studentId, sessionId));
            }
            cache.Set(key, load, CacheDuration);
            return load;
        }
    }

    private async Task<StudentAiContextSummaryDto> LoadAsync(long studentId, long sessionId)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var sender = scope.ServiceProvider.GetRequiredService<ISender>();
            return await sender.Send(new GetStudentAiContextQuery(studentId), CancellationToken.None);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Student AI context could not be loaded (student {StudentId}, session {SessionId}).", studentId, sessionId);
            throw;
        }
    }

    internal static string CacheKey(long studentId, long sessionId) => $"ai-practice:context:{studentId}:{sessionId}";
}
