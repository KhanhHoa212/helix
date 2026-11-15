using System.Text.Json.Serialization;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond.Commands.FeedDolphin;

/// <summary>Takes one food from the locker and feeds it to the dolphin.</summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record FeedDolphinCommand(string ItemKey) : IRequest<PondStateDto>;

public sealed class FeedDolphinCommandValidator : AbstractValidator<FeedDolphinCommand>
{
    public FeedDolphinCommandValidator()
    {
        RuleFor(x => x.ItemKey)
            .Must(key => PondCatalog.Find(key) is { Category: PondItemCategory.Food })
            .WithMessage("Only food can be fed.");
    }
}

public sealed class FeedDolphinCommandHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<FeedDolphinCommand, PondStateDto>
{
    public async Task<PondStateDto> Handle(FeedDolphinCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(user);
        var item = PondCatalog.Find(request.ItemKey)!;
        var today = PondCatalog.VietnamDate(clock.UtcNow);

        await context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            var dolphin = await PondStateReader.RequireDolphinAsync(context, studentId, token);
            PondStateReader.Settle(dolphin, today);

            var stock = await context.DolphinInventoryItems
                .SingleOrDefaultAsync(i => i.DolphinId == dolphin.Id && i.ItemKey == item.Key, token);
            if (stock is null || stock.Quantity <= 0)
                throw new ConflictException("Buy this food in the shop first.", "POND_ITEM_NOT_OWNED");
            if (PondCatalog.AvailableGrowth(dolphin, PondCatalog.NutritionWeight(dolphin)) == 0)
                throw new ConflictException("Reach the next level before feeding again.", "POND_UPGRADE_REQUIRED");

            stock.Quantity--;
            PondCatalog.ApplyMeal(dolphin, PondCatalog.PlanMeal(dolphin, item));
            dolphin.LastFedOn = today;
            await context.SaveChangesAsync(token);
        }, cancellationToken);

        return await PondStateReader.ReadAsync(context, studentId, today, cancellationToken);
    }
}
