using FluentValidation;
using Helix.Domain.Enums;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolPrograms;

public class GetHopeSchoolProgramsQueryValidator : AbstractValidator<GetHopeSchoolProgramsQuery>
{
    // Draft and Archived programs are not shared with Hope School.
    private static readonly string[] AllowedStatuses =
    [
        "all",
        "active",
        "completed"
    ];

    private static readonly string[] AllowedSortBys =
    [
        "name-asc",
        "name-desc",
        "students-desc",
        "classes-desc",
        "start-date",
        "newest",
        "most-students",
        "most-classes"
    ];

    public GetHopeSchoolProgramsQueryValidator()
    {
        RuleFor(x => x.PageNumber)
            .GreaterThan(0).WithMessage("Page number must be greater than 0.");

        RuleFor(x => x.PageSize)
            .InclusiveBetween(1, 100).WithMessage("Page size must be between 1 and 100.");

        RuleFor(x => x)
            .Must(x => ((long)x.PageNumber - 1) * x.PageSize <= int.MaxValue)
            .WithMessage("The requested page is outside the supported range.");

        RuleFor(x => x.Status)
            .Must(s => string.IsNullOrWhiteSpace(s) || AllowedStatuses.Contains(s.ToLowerInvariant()))
            .WithMessage($"Invalid program status. Allowed values are {string.Join(", ", AllowedStatuses.Select(s => $"'{s}'"))}.");

        RuleFor(x => x.SortBy)
            .Must(s => string.IsNullOrWhiteSpace(s) || AllowedSortBys.Contains(s.ToLowerInvariant()))
            .WithMessage($"Invalid sortBy parameter. Allowed values are {string.Join(", ", AllowedSortBys.Select(s => $"'{s}'"))}.");
    }
}
