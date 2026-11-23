using Helix.Application.Features.Sessions;
using FluentValidation;
using Helix.Application.Features.Classes.DTOs;
using MediatR;

namespace Helix.Application.Features.Classes.Queries.GetClassSchedulePreview;

public record GetClassSchedulePreviewQuery(long ClassId, ClassScheduleConfigurationDto? Schedule = null,
    string? MeetingLink = null, string? Notes = null) : IRequest<ClassSchedulePreviewDto>;

public class GetClassSchedulePreviewQueryValidator : AbstractValidator<GetClassSchedulePreviewQuery>
{
    public GetClassSchedulePreviewQueryValidator()
    {
        RuleFor(x => x.ClassId).GreaterThan(0);
        When(x => x.Schedule is not null, () => RuleFor(x => x.Schedule!).SetValidator(new ClassScheduleConfigurationValidator()));
        RuleFor(x => x.MeetingLink).MaximumLength(500).Must(MeetingLinks.IsValidOrEmpty)
            .WithMessage(MeetingLinks.InvalidMessage);
    }
}
