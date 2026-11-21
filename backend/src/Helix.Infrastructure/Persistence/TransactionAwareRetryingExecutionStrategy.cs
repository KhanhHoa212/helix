using Microsoft.EntityFrameworkCore.Storage;
using Npgsql.EntityFrameworkCore.PostgreSQL;

namespace Helix.Infrastructure.Persistence;

// Retries transient failures for ordinary queries and saves, but steps aside inside a transaction the application
// opened itself (ExecuteLockedAsync and friends). EF's retrying strategy refuses to run there at all, and replaying
// part of a locked unit of work would be wrong anyway, so those operations run once and report the failure.
public sealed class TransactionAwareRetryingExecutionStrategy(ExecutionStrategyDependencies dependencies)
    : NpgsqlRetryingExecutionStrategy(dependencies, 3, TimeSpan.FromSeconds(5), null)
{
    private bool _insideUserTransaction;

    public override bool RetriesOnFailure =>
        base.RetriesOnFailure && !_insideUserTransaction;

    protected override void OnFirstExecution()
    {
        // EF reads RetriesOnFailure while constructing its transaction services.
        // Accessing Database.CurrentTransaction from that getter recursively
        // resolves those same services and can deadlock context initialization.
        _insideUserTransaction = Dependencies.CurrentContext.Context.Database.CurrentTransaction is not null;
        base.OnFirstExecution();
    }

    protected override bool ShouldRetryOn(Exception? exception) =>
        !_insideUserTransaction && base.ShouldRetryOn(exception);
}
