using Helix.Domain.Enums;

namespace Helix.Application.Contracts.Services;

/// <summary>One AI operation as the Admin usage reports count it (no content).</summary>
public interface IAiOperation : IDisposable
{
    void Succeeded();
    void Failed(string? errorCode = null);
}

/// <summary>Opens an AI operation around work that may call several AI services (e.g. one assistant chat turn).</summary>
public interface IAiOperationTracker
{
    IAiOperation Begin(AiFeature feature, CancellationToken cancellationToken);
}
