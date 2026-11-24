using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;

namespace Helix.Application.Features.GoogleCalendar;

public enum CalendarOperation { Status, Connect, Sync, Disconnect, Callback, CreateMeet }
public sealed record CalendarRequest(CalendarOperation Operation, string? Code = null, string? State = null,
    string? Correlation = null, string? Error = null, long? SessionId = null, bool SwitchAccount = false, bool AfterGoogleSignIn = false) : IRequest<object>
{
    public override string ToString() => $"CalendarRequest {{ Operation = {Operation} }}";
}

public sealed class CalendarRequestHandler(IApplicationDbContext db, ICurrentUserService currentUser,
    IGoogleCalendarService calendar) : IRequestHandler<CalendarRequest, object>
{
    public async Task<object> Handle(CalendarRequest request, CancellationToken token)
    {
        if (request.Operation == CalendarOperation.Callback)
            return await calendar.CompleteAsync(request.Code, request.State, request.Correlation, request.Error, token);
        var actor = await CurrentActorResolver.GetRequiredAsync(db, currentUser, token);
        return request.Operation switch
        {
            CalendarOperation.Status => await calendar.StatusAsync(actor, token),
            CalendarOperation.Connect => await calendar.BeginAsync(actor, request.SwitchAccount, request.SessionId, token, request.AfterGoogleSignIn),
            CalendarOperation.Sync => await calendar.QueueAsync(actor, token),
            CalendarOperation.CreateMeet => await calendar.CreateSessionMeetAsync(actor, request.SessionId ?? 0, token),
            CalendarOperation.Disconnect => await DisconnectAsync(actor, token),
            _ => throw new ArgumentOutOfRangeException(nameof(request))
        };
    }
    private async Task<object> DisconnectAsync(AuthenticatedActor actor, CancellationToken token)
    {
        await calendar.DisconnectAsync(actor, token);
        return new { disconnected = true };
    }
}
