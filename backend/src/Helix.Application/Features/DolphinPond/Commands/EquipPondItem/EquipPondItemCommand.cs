using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond.Commands.EquipPondItem;

/// <summary>
/// Puts an owned item on the dolphin, or takes the item in that slot off when
/// <c>ItemKey</c> is null. For decorations the key is added to or removed from
/// the pond, up to the slots the dolphin's stage allows.
/// </summary>
public sealed record EquipPondItemCommand(string Category, string? ItemKey) : IRequest<PondStateDto>;

public sealed class EquipPondItemCommandValidator : AbstractValidator<EquipPondItemCommand>
{
    private static readonly string[] Slots = ["hat", "glasses", "neck", "back", "skin", "background", "effect", "decor"];

    public EquipPondItemCommandValidator()
    {
        RuleFor(x => x.Category)
            .Must(category => Slots.Contains(category)).WithMessage("Unknown slot.");
        RuleFor(x => x)
            .Must(x => x.ItemKey is null ||
                       string.Equals(PondCatalog.Find(x.ItemKey)?.Category.ToString(), x.Category, StringComparison.OrdinalIgnoreCase))
            .WithMessage("This item does not go in that slot.");
    }
}

public sealed class EquipPondItemCommandHandler : IRequestHandler<EquipPondItemCommand, PondStateDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public EquipPondItemCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<PondStateDto> Handle(EquipPondItemCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(_currentUser);

        await _context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            var dolphin = await PondStateReader.RequireDolphinAsync(_context, studentId, token);
            var key = request.ItemKey;

            if (key is not null && !PondCatalog.FreeItems.Contains(key) &&
                !await _context.DolphinInventoryItems.AnyAsync(i => i.DolphinId == dolphin.Id && i.ItemKey == key && i.Quantity > 0, token))
                throw new ConflictException("Buy this item before wearing it.", "POND_ITEM_NOT_OWNED");

            if (key is not null && !PondCatalog.CanUse(PondCatalog.Find(key)!, dolphin))
                throw new ConflictException("This item is locked for this dolphin.", "POND_ITEM_LOCKED");

            switch (request.Category)
            {
                case "hat": dolphin.EquippedHat = key; break;
                case "glasses": dolphin.EquippedGlasses = key; break;
                case "neck": dolphin.EquippedNeck = key; break;
                case "back": dolphin.EquippedBack = key; break;
                case "skin": dolphin.EquippedSkin = key ?? "ocean"; break;
                case "background": dolphin.EquippedBackground = key ?? "lagoon"; break;
                case "effect": dolphin.EquippedEffect = key; break;
                case "decor":
                    var decor = PondCatalog.ParseDecor(dolphin.DecorLayout).ToList();
                    if (key is null) decor.Clear();
                    else if (!decor.Remove(key))
                    {
                        var stage = PondCatalog.Stage(dolphin);
                        if (decor.Count >= PondCatalog.DecorSlots(stage))
                            throw new ConflictException("Your pond is full. Grow your dolphin to place more.", "POND_DECOR_FULL");
                        decor.Add(key);
                    }
                    dolphin.DecorLayout = string.Join(',', decor);
                    break;
            }

            await _context.SaveChangesAsync(token);
        }, cancellationToken);

        return await PondStateReader.ReadAsync(_context, studentId, PondCatalog.VietnamDate(_clock.UtcNow), cancellationToken);
    }
}
