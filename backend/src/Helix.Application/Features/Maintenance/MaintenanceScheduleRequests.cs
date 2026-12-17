using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace Helix.Application.Features.Maintenance;

public record MaintenanceScheduleDto(Guid? Version, DateTime? StartsAt, DateTime? EndsAt, string? Message);
public record UpcomingMaintenanceDto(DateTime StartsAt, DateTime EndsAt, string? Message);
public record UpcomingMaintenanceResponse(UpcomingMaintenanceDto? Schedule);

public static class MaintenanceScheduleCache
{
    public const string Key = "maintenance-schedule:upcoming";
    public static readonly TimeSpan Lifetime = TimeSpan.FromSeconds(30);

    /// <summary>How long after its end a window is still returned, so clients can show it finished.</summary>
    public static readonly TimeSpan EndedGrace = TimeSpan.FromHours(6);

    internal const string ConflictMessage = "The maintenance schedule changed. Reload it before saving again.";
}

public record GetMaintenanceScheduleQuery : IRequest<MaintenanceScheduleDto>;

public record SaveMaintenanceScheduleCommand(
    Guid? ExpectedVersion,
    DateTimeOffset StartsAt,
    DateTimeOffset EndsAt,
    string? Message) : IRequest<MaintenanceScheduleDto>, IAuditableCommand
{
    string IAuditableCommand.AuditAction => "Maintenance.ScheduleSaved";
    string? IAuditableCommand.AuditEntityType => "MaintenanceSchedule";
    string? IAuditableCommand.AuditEntityId => "1";
    string? IAuditableCommand.AuditDetails =>
        $"startsAt={StartsAt.UtcDateTime:O};endsAt={EndsAt.UtcDateTime:O};messageLength={Message?.Trim().Length ?? 0}";
}

public record CancelMaintenanceScheduleCommand(Guid? ExpectedVersion)
    : IRequest<MaintenanceScheduleDto>, IAuditableCommand
{
    string IAuditableCommand.AuditAction => "Maintenance.ScheduleCancelled";
    string? IAuditableCommand.AuditEntityType => "MaintenanceSchedule";
    string? IAuditableCommand.AuditEntityId => "1";
}

public record GetUpcomingMaintenanceQuery : IRequest<UpcomingMaintenanceResponse>;

public class SaveMaintenanceScheduleValidator : AbstractValidator<SaveMaintenanceScheduleCommand>
{
    public SaveMaintenanceScheduleValidator(IDateTimeService dateTime)
    {
        RuleFor(x => x.EndsAt).Must((x, _) => x.EndsAt.UtcDateTime > x.StartsAt.UtcDateTime)
            .WithMessage("The end time must be after the start time.");
        RuleFor(x => x.EndsAt).Must(x => x.UtcDateTime > dateTime.UtcNow)
            .WithMessage("The end time must be in the future.");
        RuleFor(x => x.StartsAt).Must(x => x.UtcDateTime <= dateTime.UtcNow.AddDays(90))
            .WithMessage("Schedule maintenance at most 90 days ahead.");
        RuleFor(x => x.EndsAt).Must((x, _) => x.EndsAt.UtcDateTime - x.StartsAt.UtcDateTime <= TimeSpan.FromDays(7))
            .WithMessage("A maintenance window can last at most 7 days.");
        RuleFor(x => x.StartsAt).Must(x => x.UtcDateTime.Ticks % TimeSpan.TicksPerMinute == 0)
            .WithMessage("Use whole minutes.");
        RuleFor(x => x.EndsAt).Must(x => x.UtcDateTime.Ticks % TimeSpan.TicksPerMinute == 0)
            .WithMessage("Use whole minutes.");
        RuleFor(x => x.Message).Must(x => x is null || x.Trim().Length <= 500)
            .WithMessage("The message can be at most 500 characters.");
    }
}

public class GetMaintenanceScheduleHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<GetMaintenanceScheduleQuery, MaintenanceScheduleDto>
{
    public async Task<MaintenanceScheduleDto> Handle(GetMaintenanceScheduleQuery request, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, token);
        if (actor.Role != UserRole.Admin) throw new ForbiddenAccessException();
        var item = await context.MaintenanceSchedules.AsNoTracking().SingleOrDefaultAsync(token);
        return MaintenanceScheduleMapping.ToDto(item);
    }
}

public class SaveMaintenanceScheduleHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser,
    IDateTimeService dateTime,
    IMemoryCache cache) : IRequestHandler<SaveMaintenanceScheduleCommand, MaintenanceScheduleDto>
{
    public async Task<MaintenanceScheduleDto> Handle(SaveMaintenanceScheduleCommand request, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, token);
        if (actor.Role != UserRole.Admin)
            throw new ForbiddenAccessException("Only admins may schedule maintenance.");
        // Keep direct handler callers subject to the same invariants as the API pipeline.
        await new SaveMaintenanceScheduleValidator(dateTime).ValidateAndThrowAsync(request, token);

        var item = await context.MaintenanceSchedules.SingleOrDefaultAsync(token);
        if (item?.Version != request.ExpectedVersion)
            throw new ConflictException(MaintenanceScheduleCache.ConflictMessage);
        if (item is null)
        {
            item = new MaintenanceSchedule();
            context.MaintenanceSchedules.Add(item);
        }

        var message = request.Message?.Trim();
        item.StartsAt = request.StartsAt.UtcDateTime;
        item.EndsAt = request.EndsAt.UtcDateTime;
        item.Message = string.IsNullOrEmpty(message) ? null : message;
        item.Version = Guid.NewGuid();
        item.UpdatedAt = DateTime.SpecifyKind(dateTime.UtcNow, DateTimeKind.Utc);
        item.UpdatedByUserId = actor.Id;

        await MaintenanceScheduleMapping.SaveAsync(context, token);
        cache.Remove(MaintenanceScheduleCache.Key);
        return MaintenanceScheduleMapping.ToDto(item);
    }
}

public class CancelMaintenanceScheduleHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser,
    IDateTimeService dateTime,
    IMemoryCache cache) : IRequestHandler<CancelMaintenanceScheduleCommand, MaintenanceScheduleDto>
{
    public async Task<MaintenanceScheduleDto> Handle(CancelMaintenanceScheduleCommand request, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, token);
        if (actor.Role != UserRole.Admin)
            throw new ForbiddenAccessException("Only admins may cancel maintenance.");

        var item = await context.MaintenanceSchedules.SingleOrDefaultAsync(token);
        if (item is null && request.ExpectedVersion is null) return MaintenanceScheduleMapping.ToDto(null);
        if (item?.Version != request.ExpectedVersion)
            throw new ConflictException(MaintenanceScheduleCache.ConflictMessage);

        item!.StartsAt = null;
        item.EndsAt = null;
        item.Message = null;
        item.Version = Guid.NewGuid();
        item.UpdatedAt = DateTime.SpecifyKind(dateTime.UtcNow, DateTimeKind.Utc);
        item.UpdatedByUserId = actor.Id;

        await MaintenanceScheduleMapping.SaveAsync(context, token);
        cache.Remove(MaintenanceScheduleCache.Key);
        return MaintenanceScheduleMapping.ToDto(item);
    }
}

public class GetUpcomingMaintenanceHandler(IApplicationDbContext context, IDateTimeService dateTime, IMemoryCache cache)
    : IRequestHandler<GetUpcomingMaintenanceQuery, UpcomingMaintenanceResponse>
{
    public async Task<UpcomingMaintenanceResponse> Handle(GetUpcomingMaintenanceQuery request, CancellationToken token)
    {
        if (cache.TryGetValue(MaintenanceScheduleCache.Key, out UpcomingMaintenanceResponse? cached) && cached is not null)
            return cached;

        var item = await context.MaintenanceSchedules.AsNoTracking()
            .Select(x => new { x.StartsAt, x.EndsAt, x.Message })
            .SingleOrDefaultAsync(token);
        var response = item is { StartsAt: { } starts, EndsAt: { } ends }
            && dateTime.UtcNow <= ends + MaintenanceScheduleCache.EndedGrace
                ? new UpcomingMaintenanceResponse(new UpcomingMaintenanceDto(
                    DateTime.SpecifyKind(starts, DateTimeKind.Utc), DateTime.SpecifyKind(ends, DateTimeKind.Utc), item.Message))
                : new UpcomingMaintenanceResponse(null);
        cache.Set(MaintenanceScheduleCache.Key, response, MaintenanceScheduleCache.Lifetime);
        return response;
    }
}

internal static class MaintenanceScheduleMapping
{
    public static MaintenanceScheduleDto ToDto(MaintenanceSchedule? item) => item is null
        ? new(null, null, null, null)
        : new(item.Version,
            item.StartsAt is { } s ? DateTime.SpecifyKind(s, DateTimeKind.Utc) : null,
            item.EndsAt is { } e ? DateTime.SpecifyKind(e, DateTimeKind.Utc) : null,
            item.Message);

    /// <summary>A concurrent edit, or two first inserts of the singleton row, is a conflict, not a server error.</summary>
    public static async Task SaveAsync(IApplicationDbContext context, CancellationToken token)
    {
        try
        {
            await context.SaveChangesAsync(token);
        }
        catch (Exception exception) when (exception is DbUpdateConcurrencyException or DbUpdateException)
        {
            throw new ConflictException(MaintenanceScheduleCache.ConflictMessage, exception);
        }
    }
}
