using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Sessions.Timetable;

public record TimetableConfigurationDto(Guid? Version, IReadOnlyList<TimetableSlot> Slots, bool IsDefault = false);
public record GetTimetableConfigurationQuery : IRequest<TimetableConfigurationDto>;
public record SaveTimetableConfigurationCommand(Guid? ExpectedVersion, List<TimetableSlot> Slots)
    : IRequest<TimetableConfigurationDto>;

public class SaveTimetableConfigurationValidator : AbstractValidator<SaveTimetableConfigurationCommand>
{
    public SaveTimetableConfigurationValidator()
    {
        RuleFor(x => x.Slots).NotEmpty().Must(x => x is null || x.Count <= 48)
            .WithMessage("Configure between 1 and 48 daily slots.");
        RuleForEach(x => x.Slots).NotNull().ChildRules(slot =>
        {
            slot.RuleFor(x => x.EndTime).GreaterThan(x => x.StartTime);
            slot.RuleFor(x => x.StartTime).Must(x => x.Ticks % TimeSpan.TicksPerMinute == 0)
                .WithMessage("Use whole minutes for slot times.");
            slot.RuleFor(x => x.EndTime).Must(x => x.Ticks % TimeSpan.TicksPerMinute == 0)
                .WithMessage("Use whole minutes for slot times.");
        });
        RuleFor(x => x.Slots).Must(slots => slots is null || slots.Any(x => x is null)
            || slots.Select((slot, index) => slot.Number == index + 1
                && (index == 0 || slots[index - 1].StartTime < slot.StartTime)).All(x => x))
            .WithMessage("Number slots by increasing start time, starting at 1. Each start time must be unique.");
    }
}

public class GetTimetableConfigurationHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<GetTimetableConfigurationQuery, TimetableConfigurationDto>
{
    public async Task<TimetableConfigurationDto> Handle(GetTimetableConfigurationQuery request, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, token);
        if (actor.Role == UserRole.HopeSchoolRepresentative) throw new ForbiddenAccessException();
        var item = await context.TimetableConfigurations.AsNoTracking().SingleOrDefaultAsync(token);
        return item is null ? new(null, await TimetableDefaults.ReadAsync(context, token), true)
            : new(item.Version, item.Slots);
    }
}

public class SaveTimetableConfigurationHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<SaveTimetableConfigurationCommand, TimetableConfigurationDto>
{
    public async Task<TimetableConfigurationDto> Handle(SaveTimetableConfigurationCommand request, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, token);
        if (actor.Role != UserRole.Coordinator)
            throw new ForbiddenAccessException("Only coordinators may configure school-wide slots.");
        // Keep direct handler callers subject to the same invariants as the API pipeline.
        await new SaveTimetableConfigurationValidator().ValidateAndThrowAsync(request, token);
        TimetableConfigurationDto result = null!;
        await context.ExecuteTimetableConfigurationAsync(async ct =>
        {
            var item = await context.TimetableConfigurations.SingleOrDefaultAsync(ct);
            if (item?.Version != request.ExpectedVersion)
                throw new ConflictException("The slot configuration changed. Reload it before saving again.");
            if (item is null)
            {
                item = new TimetableConfiguration();
                context.TimetableConfigurations.Add(item);
            }
            item.Slots = request.Slots.ToList();
            item.Version = Guid.NewGuid();
            try
            {
                await context.SaveChangesAsync(ct);
            }
            catch (DbUpdateConcurrencyException exception)
            {
                throw new ConflictException("The slot configuration changed. Reload it before saving again.", exception);
            }
            result = new(item.Version, item.Slots);
        }, token);
        return result;
    }
}
