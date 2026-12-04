using FluentValidation;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiReports;

public sealed record GetAiFeatureUsersQuery(AiFeature Feature, int Days = 30, int PageNumber = 1, int PageSize = 10)
    : IRequest<PagedResponse<AiFeatureUserUsageDto>>;

public sealed class GetAiFeatureUsersQueryValidator : AbstractValidator<GetAiFeatureUsersQuery>
{
    public GetAiFeatureUsersQueryValidator()
    {
        RuleFor(x => x.Feature).IsInEnum();
        RuleFor(x => x.Days).InclusiveBetween(1, 365);
        RuleFor(x => x.PageNumber).GreaterThan(0);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
        RuleFor(x => x)
            .Must(x => ((long)x.PageNumber - 1) * x.PageSize <= int.MaxValue)
            .WithMessage("The requested page is outside the supported range.");
    }
}

/// <summary>
/// One row per person who used the feature in the period, most active first. Background operations (no user) are not
/// listed; the feature report counts them as system operations. Counts only.
/// </summary>
public sealed class GetAiFeatureUsersQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetAiFeatureUsersQuery, PagedResponse<AiFeatureUserUsageDto>>
{
    public async Task<PagedResponse<AiFeatureUserUsageDto>> Handle(
        GetAiFeatureUsersQuery request, CancellationToken cancellationToken)
    {
        await AiUsageAggregates.RequireAdminAsync(context, currentUser, cancellationToken);

        var period = AiReportPeriod.For(clock.UtcNow, request.Days);
        var window = AiUsageAggregates.BuildWindowQuery(context, period.From, period.To, request.Feature);
        var perUser = AiUsageAggregates.BuildUserUsageQuery(window);

        var total = await perUser.CountAsync(cancellationToken);
        var page = await AiUsageAggregates.BuildUserPageQuery(perUser, request.PageNumber, request.PageSize)
            .ToListAsync(cancellationToken);

        var ids = page.Select(u => u.UserId).ToList();
        var people = await context.Users.AsNoTracking()
            .Where(u => ids.Contains(u.Id))
            .Select(u => new { u.Id, u.FullName, u.Email, u.Role })
            .ToDictionaryAsync(u => u.Id, cancellationToken);

        var items = page.Select(u =>
        {
            people.TryGetValue(u.UserId, out var person);
            return new AiFeatureUserUsageDto(
                u.UserId, person?.FullName ?? string.Empty, person?.Email ?? string.Empty,
                person?.Role ?? UserRole.Student, u.Operations, u.Failed, u.Tokens, u.LastUsedAt);
        }).ToList();

        return new PagedResponse<AiFeatureUserUsageDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = total
        };
    }
}
