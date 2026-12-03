using Helix.Application.Contracts.Services;

namespace Helix.API.Services;

/// <summary>
/// Scoped bridge between the chat turn (which reports steps) and the streaming endpoint (which writes them to the client).
/// Nothing is attached on ordinary requests, so reporting does nothing there. Reporting never throws.
/// </summary>
public sealed class AssistantTurnProgressRelay : IAssistantTurnProgress
{
    private Action<AssistantProgressStep>? _sink;

    public void Attach(Action<AssistantProgressStep> sink) => _sink = sink;

    public ValueTask ReportAsync(AssistantProgressStep step, CancellationToken ct)
    {
        _sink?.Invoke(step);
        return ValueTask.CompletedTask;
    }
}
