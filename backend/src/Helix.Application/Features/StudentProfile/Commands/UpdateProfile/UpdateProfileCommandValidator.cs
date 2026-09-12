using FluentValidation;

namespace Helix.Application.Features.StudentProfile.Commands.UpdateProfile;

public class UpdateProfileCommandValidator : AbstractValidator<UpdateProfileCommand>
{
    public UpdateProfileCommandValidator()
    {
        RuleFor(x => x.PreferredSchedule)
            .NotEmpty().WithMessage("Preferred schedule is required.");
            
        RuleFor(x => x.LearningGoals)
            .MaximumLength(1000).WithMessage("Learning goals must not exceed 1000 characters.");
            
        RuleFor(x => x.SelfAssessedLevel)
            .MaximumLength(50).WithMessage("Self assessed level must not exceed 50 characters.");
    }
}
