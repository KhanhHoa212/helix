using System.Text.Json.Serialization;
using System.Security.Cryptography;
using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond.Commands.UpgradeDolphin;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpgradeDolphinCommand(Guid RequestId, int ExpectedLevel) : IRequest<PondUpgradeResultDto>;

public sealed class UpgradeDolphinCommandValidator : AbstractValidator<UpgradeDolphinCommand>
{
    public UpgradeDolphinCommandValidator()
    {
        RuleFor(x => x.RequestId).NotEmpty();
        RuleFor(x => x.ExpectedLevel).InclusiveBetween(1, 4);
    }
}

public interface IPondUpgradeRandom
{
    int NextPercent();
}

public sealed class PondUpgradeRandom : IPondUpgradeRandom
{
    public int NextPercent() => RandomNumberGenerator.GetInt32(100);
}

public sealed class UpgradeDolphinCommandHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser,
    IDateTimeService clock,
    IPondUpgradeRandom random) : IRequestHandler<UpgradeDolphinCommand, PondUpgradeResultDto>
{
    public async Task<PondUpgradeResultDto> Handle(UpgradeDolphinCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(currentUser);
        var sourceKey = $"upgrade:{request.RequestId:N}";
        PondUpgradeOutcome? outcome = null;

        await context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            var dolphin = await PondStateReader.RequireDolphinAsync(context, studentId, token);
            var previous = await context.DolphinCoinEntries.AsNoTracking()
                .SingleOrDefaultAsync(e => e.DolphinId == dolphin.Id && e.SourceKey == sourceKey, token);
            if (previous is not null)
            {
                if (await context.DolphinCoinEntries.AnyAsync(e => e.DolphinId == dolphin.Id &&
                        e.SourceType == "change" && e.Id > previous.Id, token))
                    throw new ConflictException("This upgrade belongs to the previous dolphin.", "DOLPHIN_POND_CHANGED");
                outcome = JsonSerializer.Deserialize<PondUpgradeOutcome>(previous.Detail!)!;
                if (outcome.FromLevel != request.ExpectedLevel)
                    throw new ConflictException("This upgrade request belongs to a different level.", "DOLPHIN_POND_CHANGED");
                return;
            }

            var today = PondCatalog.VietnamDate(clock.UtcNow);
            PondStateReader.Settle(dolphin, today);
            var level = PondCatalog.Level(dolphin);
            if (level != request.ExpectedLevel)
                throw new ConflictException("The dolphin level changed. Refresh and try again.", "DOLPHIN_POND_CHANGED");
            var rule = PondCatalog.NextUpgrade(dolphin);
            if (rule is null || dolphin.WeightGrams < rule.WeightGrams)
                throw new ConflictException("The dolphin has not reached the required weight.", "POND_UPGRADE_WEIGHT");

            var keys = rule.Ingredients.Select(i => i.ItemKey).ToArray();
            var materials = await context.DolphinInventoryItems
                .Where(i => i.DolphinId == dolphin.Id && keys.Contains(i.ItemKey))
                .ToDictionaryAsync(i => i.ItemKey, token);
            if (rule.Ingredients.Any(i => !materials.TryGetValue(i.ItemKey, out var material) || material.Quantity < i.Quantity))
                throw new ConflictException("Collect all required materials before upgrading.", "POND_UPGRADE_MATERIALS");

            var success = PondCatalog.UpgradeSucceeded(rule, random.NextPercent());
            foreach (var ingredient in rule.Ingredients)
                materials[ingredient.ItemKey].Quantity -= ingredient.Quantity;

            dolphin.UpgradeAttempts++;
            if (success) dolphin.GrowthLevel = rule.TargetLevel;
            outcome = new PondUpgradeOutcome(success, level, PondCatalog.Level(dolphin), rule.SuccessPercent);
            // Recording the result in the same transaction makes a lost-response retry safe.
            context.DolphinCoinEntries.Add(new DolphinCoinEntry
            {
                DolphinId = dolphin.Id,
                SourceKey = sourceKey,
                SourceType = "upgrade",
                Amount = 0,
                Detail = JsonSerializer.Serialize(outcome),
            });
            await context.SaveChangesAsync(token);
        }, cancellationToken);

        return new PondUpgradeResultDto(outcome!, await PondStateReader.ReadAsync(
            context, studentId, PondCatalog.VietnamDate(clock.UtcNow), cancellationToken));
    }
}
