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

    private sealed record SensitiveRequest(string Token) : IRequest<Unit>;

    private sealed class CapturingLogger<T> : ILogger<T>
    {
        public List<string> Messages { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel,
            EventId eventId,
            TState state,
            Exception? exception,
            Func<TState, Exception?, string> formatter) => Messages.Add(formatter(state, exception));
    }
}
