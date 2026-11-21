using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using Npgsql;

namespace Helix.UnitTests.Infrastructure;

public class TransactionAwareRetryingExecutionStrategyTests
{
    private const string Connection = "Host=localhost;Database=unit_test;Username=unit_test;Password=unused";

    [Fact]
    public async Task ContextInitialization_DoesNotRecursivelyResolveTransactionServices()
    {
        await Task.Run(() =>
        {
            using var context = CreateContext();
            Assert.Null(context.Database.CurrentTransaction);
            Assert.True(context.Database.CreateExecutionStrategy().RetriesOnFailure);
        }).WaitAsync(TimeSpan.FromSeconds(5));
    }

    [Fact]
    public async Task WithoutUserTransaction_RetriesTransientFailure()
    {
        using var context = CreateContext();
        var attempts = 0;
        var result = await context.Database.CreateExecutionStrategy().ExecuteAsync(() =>
        {
            if (++attempts == 1) throw TransientFailure();
            return Task.FromResult(42);
        });

        Assert.Equal(42, result);
        Assert.Equal(2, attempts);
    }

    [Fact]
    public async Task WithUserTransaction_DoesNotReplayTransientFailure()
    {
        var transactionManager = new Mock<IDbContextTransactionManager>();
        transactionManager.SetupGet(x => x.CurrentTransaction).Returns(Mock.Of<IDbContextTransaction>());
        using var services = new ServiceCollection().AddEntityFrameworkNpgsql()
            .AddSingleton(transactionManager.Object).BuildServiceProvider();
        using var context = CreateContext(services);
        var attempts = 0;
        var error = TransientFailure();
        var strategy = context.Database.CreateExecutionStrategy();

        var actual = await Assert.ThrowsAsync<PostgresException>(() => strategy.ExecuteAsync<int>(() =>
        {
            attempts++;
            throw error;
        }));

        Assert.Same(error, actual);
        Assert.Equal(1, attempts);
        Assert.False(strategy.RetriesOnFailure);
    }

    private static ProbeContext CreateContext(IServiceProvider? services = null)
    {
        var options = new DbContextOptionsBuilder<ProbeContext>().UseNpgsql(Connection,
            provider => provider.ExecutionStrategy(d => new TransactionAwareRetryingExecutionStrategy(d)));
        if (services is not null) options.UseInternalServiceProvider(services);
        return new ProbeContext(options.Options);
    }

    private static PostgresException TransientFailure() =>
        new("Synthetic serialization failure", "ERROR", "ERROR", PostgresErrorCodes.SerializationFailure);

    private sealed class ProbeContext(DbContextOptions<ProbeContext> options) : DbContext(options);
}
