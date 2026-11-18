using Helix.Application.Common.Behaviors;
using MediatR;
using Microsoft.Extensions.Logging;

namespace Helix.UnitTests.Common;

public class UnhandledExceptionBehaviorTests
{
    [Fact]
    public async Task Handle_WhenRequestFails_DoesNotLogRequestPayload()
    {
        var logger = new CapturingLogger<UnhandledExceptionBehavior<SensitiveRequest, Unit>>();
        var behavior = new UnhandledExceptionBehavior<SensitiveRequest, Unit>(logger);
        const string secret = "refresh-token-must-not-appear";

        await Assert.ThrowsAsync<InvalidOperationException>(() => behavior.Handle(
            new SensitiveRequest(secret),
            _ => throw new InvalidOperationException("failure"),
            CancellationToken.None));

        Assert.DoesNotContain(secret, logger.Messages);
        Assert.Contains(logger.Messages, message => message.Contains(nameof(SensitiveRequest), StringComparison.Ordinal));
    }

    [Fact]
    public async Task Handle_WhenTheCallerCancelled_DoesNotLogAnError()
    {
        var logger = new CapturingLogger<UnhandledExceptionBehavior<SensitiveRequest, Unit>>();
        var behavior = new UnhandledExceptionBehavior<SensitiveRequest, Unit>(logger);
        using var source = new CancellationTokenSource();
        source.Cancel();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => behavior.Handle(
            new SensitiveRequest("x"),
            token => throw new TaskCanceledException("cancelled", null, token),
            source.Token));

        Assert.DoesNotContain(LogLevel.Error, logger.Levels);
    }

    [Fact]
    public async Task Handle_WhenCancellationDidNotComeFromTheCaller_StillLogsAnError()
    {
        var logger = new CapturingLogger<UnhandledExceptionBehavior<SensitiveRequest, Unit>>();
        var behavior = new UnhandledExceptionBehavior<SensitiveRequest, Unit>(logger);

        // An internal timeout cancels something the caller did not cancel: that is a real fault to investigate.
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => behavior.Handle(
            new SensitiveRequest("x"),
            _ => throw new OperationCanceledException("internal timeout"),
            CancellationToken.None));

        Assert.Contains(LogLevel.Error, logger.Levels);
    }

    private sealed record SensitiveRequest(string Token) : IRequest<Unit>;

    private sealed class CapturingLogger<T> : ILogger<T>
    {
        public List<string> Messages { get; } = [];
        public List<LogLevel> Levels { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel,
            EventId eventId,
            TState state,
            Exception? exception,
            Func<TState, Exception?, string> formatter)
        {
            Levels.Add(logLevel);
            Messages.Add(formatter(state, exception));
        }
    }
}
