using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using MediatR;

namespace Helix.Application.Features.DolphinPond.Commands.DigestPondMeal;

public sealed record DigestPondMealCommand : IRequest<PondStateDto>;

public sealed class DigestPondMealCommandHandler(IApplicationDbContext context, ICurrentUserService user, IDateTimeService clock)
    : IRequestHandler<DigestPondMealCommand, PondStateDto>
{
    public async Task<PondStateDto> Handle(DigestPondMealCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(user);
        var today = PondCatalog.VietnamDate(clock.UtcNow);
        await context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            var dolphin = await PondStateReader.RequireDolphinAsync(context, studentId, token);
            PondStateReader.Settle(dolphin, today);
            if (PondCatalog.Profile(dolphin.Species).GrowthStyle != "nibble" || dolphin.StoredNutritionGrams == 0)
                throw new ConflictException("No stored meal is ready for another bite.", "POND_DIGEST_UNAVAILABLE");
            PondCatalog.DigestNibble(dolphin);
            dolphin.LastFedOn = today;
            await context.SaveChangesAsync(token);
        }, cancellationToken);
        return await PondStateReader.ReadAsync(context, studentId, today, cancellationToken);
    }
}
