using FluentValidation;

namespace Helix.Application.Features.Assignments.Commands.UpdateAssignment;

public class UpdateAssignmentCommandValidator : AbstractValidator<UpdateAssignmentCommand>
{
    public UpdateAssignmentCommandValidator()
    {
        RuleFor(command => command.AssignmentId).GreaterThan(0);
        RuleFor(command => command.Title).NotEmpty().MaximumLength(255);
        RuleFor(command => command.SkillAreaId).GreaterThan(0);
        RuleFor(command => command.Deadline).NotEqual(default(DateTimeOffset));
        RuleFor(command => command.MaxScore).GreaterThan(0).PrecisionScale(6, 2, false);
        RuleFor(command => command.LatePenaltyPercent).InclusiveBetween(0, 100).PrecisionScale(5, 2, false);
        RuleFor(command => command.MaxResubmissionCount).InclusiveBetween((short)0, (short)99);
        RuleFor(command => command.MaxSubmissionFiles).InclusiveBetween((short)1, (short)5);
        RuleFor(command => command.MaxResubmissionCount)
            .Equal((short)0)
            .When(command => !command.AllowResubmission)
            .WithMessage("Max resubmission count must be zero when resubmission is disabled.");
        RuleFor(command => command.MaxResubmissionCount)
            .GreaterThanOrEqualTo((short)1)
            .When(command => command.AllowResubmission)
            .WithMessage("Max resubmission count must be at least 1 when resubmission is enabled.");
        RuleFor(command => command.LatePenaltyPercent)
            .Equal(0)
            .WithMessage("Late submission is not supported; the penalty must be zero.");
        RuleFor(command => command.AllowLateSubmission)
            .Equal(false)
            .WithMessage("Late submission is not supported. A mentor may reopen with a new deadline instead.");
        RuleFor(command => command.SessionId).GreaterThan(0).When(command => command.SessionId.HasValue);
        RuleFor(command => command)
            .Must(command => !command.SessionId.HasValue || !command.ClearSession)
            .WithMessage("Cannot specify both SessionId and ClearSession.");
    }
}
