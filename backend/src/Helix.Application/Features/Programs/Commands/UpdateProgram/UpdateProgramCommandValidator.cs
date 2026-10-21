using FluentValidation;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Programs.Commands.UpdateProgram;

public class UpdateProgramCommandValidator : AbstractValidator<UpdateProgramCommand>
{
    public UpdateProgramCommandValidator()
    {
        RuleFor(x => x.Id)
            .GreaterThan(0).WithMessage("Program ID is invalid.");

        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Program name is required.")
            .MaximumLength(200).WithMessage("Program name must not exceed 200 characters.");

        RuleFor(x => x.Description)
            .MaximumLength(2000).WithMessage("Description must not exceed 2000 characters.");

        RuleFor(x => x.HopeSchoolLink)
            .MaximumLength(255).WithMessage("Hope School reference must not exceed 255 characters.");

        RuleFor(x => x.Status)
            .IsInEnum().WithMessage("Program status is invalid.")
            .NotEqual(ProgramStatus.Archived)
            .WithMessage("Use the archive action to archive a program.");

        RuleFor(x => x).Must(x => x.StartDate.HasValue == x.EndDate.HasValue)
            .WithMessage("Set both start and end dates.").WithName("EndDate");
        RuleFor(x => x)
            .Must(x => !x.StartDate.HasValue || !x.EndDate.HasValue || x.EndDate >= x.StartDate)
            .WithMessage("End date must be on or after the start date.")
            .WithName("EndDate");
    }
}
