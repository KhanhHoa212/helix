using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Helix.Infrastructure.Persistence;

/// <summary>
/// What one request (one DI scope) asked of the database: how many commands, how long they took, and how long it waited to get a
/// connection. The database is remote and every round trip costs, so the request log line shows these next to the total time;
/// a slow request then says whether it ran many commands, slow ones, or waited for the pool.
/// </summary>
public sealed class DbUsage
{
    private int _commands;
    private long _commandTicks;
    private int _opens;
    private long _openTicks;

    public int Commands => Volatile.Read(ref _commands);
    public double CommandMilliseconds => TimeSpan.FromTicks(Interlocked.Read(ref _commandTicks)).TotalMilliseconds;

    /// <summary>Connection opens. EF opens and closes around each command, so most are a pooled connection handed back at once.</summary>
    public int Opens => Volatile.Read(ref _opens);

    /// <summary>Time spent opening: waiting for a free pooled connection, or making a new one (about a second to the shared pooler).</summary>
    public double OpenMilliseconds => TimeSpan.FromTicks(Interlocked.Read(ref _openTicks)).TotalMilliseconds;

    internal void AddCommand(TimeSpan duration)
    {
        Interlocked.Increment(ref _commands);
        Interlocked.Add(ref _commandTicks, duration.Ticks);
    }

    internal void AddOpen(TimeSpan duration)
    {
        Interlocked.Increment(ref _opens);
        Interlocked.Add(ref _openTicks, duration.Ticks);
    }
}

/// <summary>Counts every command of the context's scope into its <see cref="DbUsage"/>.</summary>
internal sealed class DbUsageCommandInterceptor(DbUsage usage) : DbCommandInterceptor
{
    public override DbDataReader ReaderExecuted(DbCommand command, CommandExecutedEventData eventData, DbDataReader result)
    {
        usage.AddCommand(eventData.Duration);
        return result;
    }

    public override ValueTask<DbDataReader> ReaderExecutedAsync(DbCommand command, CommandExecutedEventData eventData,
        DbDataReader result, CancellationToken cancellationToken = default)
    {
        usage.AddCommand(eventData.Duration);
        return ValueTask.FromResult(result);
    }

    public override int NonQueryExecuted(DbCommand command, CommandExecutedEventData eventData, int result)
    {
        usage.AddCommand(eventData.Duration);
        return result;
    }

    public override ValueTask<int> NonQueryExecutedAsync(DbCommand command, CommandExecutedEventData eventData, int result,
        CancellationToken cancellationToken = default)
    {
        usage.AddCommand(eventData.Duration);
        return ValueTask.FromResult(result);
    }

    public override object? ScalarExecuted(DbCommand command, CommandExecutedEventData eventData, object? result)
    {
        usage.AddCommand(eventData.Duration);
        return result;
    }

    public override ValueTask<object?> ScalarExecutedAsync(DbCommand command, CommandExecutedEventData eventData, object? result,
        CancellationToken cancellationToken = default)
    {
        usage.AddCommand(eventData.Duration);
        return ValueTask.FromResult(result);
    }

    public override void CommandFailed(DbCommand command, CommandErrorEventData eventData) => usage.AddCommand(eventData.Duration);

    public override Task CommandFailedAsync(DbCommand command, CommandErrorEventData eventData,
        CancellationToken cancellationToken = default)
    {
        usage.AddCommand(eventData.Duration);
        return Task.CompletedTask;
    }
}

/// <summary>Times every connection open of the context's scope, pool wait included, into its <see cref="DbUsage"/>.</summary>
internal sealed class DbUsageConnectionInterceptor(DbUsage usage) : DbConnectionInterceptor
{
    public override void ConnectionOpened(DbConnection connection, ConnectionEndEventData eventData) =>
        usage.AddOpen(eventData.Duration);

    public override Task ConnectionOpenedAsync(DbConnection connection, ConnectionEndEventData eventData,
        CancellationToken cancellationToken = default)
    {
        usage.AddOpen(eventData.Duration);
        return Task.CompletedTask;
    }
}
