using FluentValidation;

namespace Helix.Application.Features.HopeSchool.Queries.ExportHopeSchoolStudents;

public class ExportHopeSchoolStudentsQueryValidator : AbstractValidator<ExportHopeSchoolStudentsQuery>
{
    private static readonly string[] ValidPlacementStatuses = ["All", "Placed", "Unassigned", "Moved"];

    public ExportHopeSchoolStudentsQueryValidator()
    {
        RuleFor(x => x.PlacementStatus)
            .Must(status => string.IsNullOrWhiteSpace(status) || ValidPlacementStatuses.Any(s => string.Equals(s, status.Trim(), StringComparison.OrdinalIgnoreCase)))
            .WithMessage($"Placement status must be one of: {string.Join(", ", ValidPlacementStatuses)}.");

        RuleFor(x => x.SearchTerm).MaximumLength(200);
    }
}
