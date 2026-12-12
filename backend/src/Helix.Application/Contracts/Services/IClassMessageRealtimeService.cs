using Helix.Application.Features.ClassMessages.DTOs;

namespace Helix.Application.Contracts.Services;

/// <summary>
/// Pushes a new class Q&amp;A message straight to the open chat of each participant. These pushes
/// are the chat's own channel: they do not create bell notifications.
/// </summary>
public interface IClassMessageRealtimeService
{
    Task PushClassMessageAsync(
        long userId,
        ClassMessageRealtimeDto payload,
        CancellationToken cancellationToken = default);
}
