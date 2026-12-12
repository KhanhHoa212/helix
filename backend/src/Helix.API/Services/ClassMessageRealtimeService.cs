using Helix.API.Hubs;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassMessages.DTOs;
using Microsoft.AspNetCore.SignalR;

namespace Helix.API.Services;

public class ClassMessageRealtimeService : IClassMessageRealtimeService
{
    public const string ReceiveClassMessageMethod = "ReceiveClassMessage";

    private readonly IHubContext<NotificationHub> _hubContext;
    private readonly ILogger<ClassMessageRealtimeService> _logger;

    public ClassMessageRealtimeService(
        IHubContext<NotificationHub> hubContext,
        ILogger<ClassMessageRealtimeService> logger)
    {
        _hubContext = hubContext;
        _logger = logger;
    }

    public async Task PushClassMessageAsync(
        long userId,
        ClassMessageRealtimeDto payload,
        CancellationToken cancellationToken = default)
    {
        if (userId <= 0) return;
        try
        {
            await _hubContext.Clients
                .User(userId.ToString())
                .SendAsync(ReceiveClassMessageMethod, payload, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to push class message {MessageId} to user {UserId}", payload.Message.Id, userId);
        }
    }
}
