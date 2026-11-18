using FluentValidation;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentsTracking;

public class GetHopeSchoolStudentsTrackingQueryValidator : AbstractValidator<GetHopeSchoolStudentsTrackingQuery>
{
    private static readonly string[] ValidPlacementStatuses = ["All", "Placed", "Unassigned", "Moved"];

    public GetHopeSchoolStudentsTrackingQueryValidator()
    {
        RuleFor(x => x.PageNumber)
            .GreaterThan(0).WithMessage("Page number must be greater than 0.");

        RuleFor(x => x.PageSize)
            .InclusiveBetween(1, 100).WithMessage("Page size must be between 1 and 100.");

        RuleFor(x => x)
            .Must(x => ((long)x.PageNumber - 1) * x.PageSize <= int.MaxValue)
            .WithMessage("The requested page is outside the supported range.");

        RuleFor(x => x.PlacementStatus)
            .Must(status => string.IsNullOrWhiteSpace(status) || ValidPlacementStatuses.Any(s => string.Equals(s, status.Trim(), StringComparison.OrdinalIgnoreCase)))
            .WithMessage($"Placement status must be one of: {string.Join(", ", ValidPlacementStatuses)}.");
    }
}
