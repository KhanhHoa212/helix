using System.Text.Json.Serialization;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond.Commands.BuyPondItem;

/// <summary>Every purchase enters the dolphin's inventory. Food is eaten later with FeedDolphinCommand.</summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record BuyPondItemCommand(string ItemKey, int Quantity = 1) : IRequest<PondStateDto>;

public sealed class BuyPondItemCommandValidator : AbstractValidator<BuyPondItemCommand>
{
    public BuyPondItemCommandValidator()
    {
        RuleFor(x => x.ItemKey)
            .Must(key => PondCatalog.Find(key) is { Price: > 0 })
            .WithMessage("This item is not for sale.");
        RuleFor(x => x.Quantity).InclusiveBetween(1, 999);
        RuleFor(x => x).Must(x => x.Quantity == 1 || PondCatalog.Find(x.ItemKey)?.Category is PondItemCategory.Material or PondItemCategory.Food)
            .WithMessage("Only food and breakthrough materials can be bought in bulk.");
        RuleFor(x => x.Quantity).LessThanOrEqualTo(PondCatalog.MaxFoodStack)
            .When(x => PondCatalog.Find(x.ItemKey)?.Category == PondItemCategory.Food);
    }
}

public sealed class BuyPondItemCommandHandler : IRequestHandler<BuyPondItemCommand, PondStateDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public BuyPondItemCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<PondStateDto> Handle(BuyPondItemCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(_currentUser);
        var item = PondCatalog.Find(request.ItemKey)!;

        await _context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            var dolphin = await PondStateReader.RequireDolphinAsync(_context, studentId, token);
            var today = PondCatalog.VietnamDate(_clock.UtcNow);
            PondStateReader.Settle(dolphin, today);
            var isFood = item.Category == PondItemCategory.Food;
            var price = checked(PondCatalog.PriceOn(item, PondCatalog.DailyDeals(today)) * request.Quantity);

            var inventory = await _context.DolphinInventoryItems
                .SingleOrDefaultAsync(i => i.DolphinId == dolphin.Id && i.ItemKey == item.Key, token);
            if (!isFood && item.Category != PondItemCategory.Material && inventory?.Quantity > 0)
                throw new ConflictException("Your dolphin already has this.", "POND_ITEM_OWNED");

            if (!PondCatalog.CanUse(item, dolphin))
                throw new ConflictException("Your dolphin needs to grow before it can use this.", "POND_ITEM_LOCKED");

            if (isFood && (inventory?.Quantity ?? 0) + request.Quantity > PondCatalog.MaxFoodStack)
                throw new ConflictException("The food locker is full for this food.", "POND_FOOD_FULL");
            if (item.Category == PondItemCategory.Material && (inventory?.Quantity ?? 0) + request.Quantity > 999)
                throw new ConflictException("Material stack is full.", "POND_MATERIAL_FULL");
            if (dolphin.CoinBalance < price)
                throw new ConflictException("Not enough coins yet. Keep studying to earn more.", "POND_NOT_ENOUGH_COINS");

            dolphin.CoinBalance -= price;
            _context.DolphinCoinEntries.Add(new DolphinCoinEntry
            {
                DolphinId = dolphin.Id,
                SourceKey = FormattableString.Invariant($"purchase:{item.Key}:{Guid.NewGuid():N}"),
                SourceType = "purchase",
                Amount = -price,
                Detail = item.Key,
            });

            if (inventory is null)
                _context.DolphinInventoryItems.Add(new DolphinInventoryItem { DolphinId = dolphin.Id, ItemKey = item.Key, Quantity = request.Quantity });
            else
                inventory.Quantity += request.Quantity;

            await _context.SaveChangesAsync(token);
        }, cancellationToken);

        return await PondStateReader.ReadAsync(_context, studentId, PondCatalog.VietnamDate(_clock.UtcNow), cancellationToken);
    }
}
