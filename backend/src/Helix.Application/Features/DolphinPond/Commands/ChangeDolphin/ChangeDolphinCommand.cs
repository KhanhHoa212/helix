using System.Text.Json;
using System.Text.Json.Serialization;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond.Commands.ChangeDolphin;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ChangeDolphinCommand(Guid RequestId, string Species, string Name, DateTimeOffset ExpectedUpdatedAt)
    : IRequest<PondStateDto>;

public sealed class ChangeDolphinCommandValidator : AbstractValidator<ChangeDolphinCommand>
{
    public ChangeDolphinCommandValidator()
    {
        RuleFor(x => x.RequestId).NotEmpty();
        RuleFor(x => x.Species).Must(PondCatalog.IsSpecies).WithMessage("Choose a dolphin species.");
        RuleFor(x => x.Name).Must(name => !string.IsNullOrWhiteSpace(name) && name.Trim().Length <= 20)
            .WithMessage("Use a name between 1 and 20 characters.");
        RuleFor(x => x.ExpectedUpdatedAt).NotEmpty();
    }
}

public sealed class ChangeDolphinCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<ChangeDolphinCommand, PondStateDto>
{
    public async Task<PondStateDto> Handle(ChangeDolphinCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(currentUser);
        var today = PondCatalog.VietnamDate(clock.UtcNow);
        var key = $"change:{request.RequestId:N}";
        await context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            var dolphin = await PondStateReader.RequireDolphinAsync(context, studentId, token);
            var receipt = JsonSerializer.Serialize(new ChangeReceipt(request.Species, request.Name.Trim()));
            var previous = await context.DolphinCoinEntries.AsNoTracking()
                .SingleOrDefaultAsync(e => e.DolphinId == dolphin.Id && e.SourceKey == key, token);
            if (previous is not null)
            {
                if (previous.Detail != receipt)
                    throw new ConflictException("This request was already used for a different dolphin.", "DOLPHIN_POND_CHANGED");
                return; // Lost-response retries must never reset a fish twice.
            }
            if (dolphin.UpdatedAt != request.ExpectedUpdatedAt)
                throw new ConflictException("The dolphin changed. Reload before changing species.", "DOLPHIN_POND_CHANGED");
            if (dolphin.Species == request.Species)
                throw new ConflictException("Choose a different species.", "POND_SAME_SPECIES");

            dolphin.Species = request.Species;
            dolphin.Name = request.Name.Trim();
            dolphin.WeightGrams = PondCatalog.StartWeightGrams;
            dolphin.GrowthLevel = 1;
            dolphin.UpgradeAttempts = 0;
            dolphin.StoredNutritionGrams = 0;
            dolphin.FeedingCycle = 0;
            dolphin.DietHistory = string.Empty;
            dolphin.WeightUpdatedOn = today;
            dolphin.LastFedOn = null;
            // Wallet, inventory, check-in streak, adoption time and reward history stay intact.
            bool Wearable(string? itemKey) => itemKey is not null && PondCatalog.Find(itemKey) is { } item && PondCatalog.CanUse(item, dolphin);
            if (!Wearable(dolphin.EquippedHat)) dolphin.EquippedHat = null;
            if (!Wearable(dolphin.EquippedGlasses)) dolphin.EquippedGlasses = null;
            if (!Wearable(dolphin.EquippedNeck)) dolphin.EquippedNeck = null;
            if (!Wearable(dolphin.EquippedBack)) dolphin.EquippedBack = null;
            if (!Wearable(dolphin.EquippedEffect)) dolphin.EquippedEffect = null;
            if (!Wearable(dolphin.EquippedSkin)) dolphin.EquippedSkin = "ocean";
            if (!Wearable(dolphin.EquippedBackground)) dolphin.EquippedBackground = "lagoon";
            dolphin.DecorLayout = string.Join(',', PondCatalog.ParseDecor(dolphin.DecorLayout).Where(Wearable));
            context.DolphinCoinEntries.Add(new DolphinCoinEntry
            {
                DolphinId = dolphin.Id, SourceKey = key, SourceType = "change", Amount = 0, Detail = receipt,
            });
            await context.SaveChangesAsync(token);
        }, cancellationToken);
        return await PondStateReader.ReadAsync(context, studentId, today, cancellationToken);
    }

    private sealed record ChangeReceipt(string Species, string Name);
}
