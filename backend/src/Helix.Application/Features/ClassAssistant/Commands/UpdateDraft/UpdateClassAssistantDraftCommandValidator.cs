using System.Globalization;
using System.Text.RegularExpressions;
using FluentValidation;
using Helix.Application.Features.ClassAssistant.Common;

namespace Helix.Application.Features.ClassAssistant.Commands.UpdateDraft;

public sealed partial class UpdateClassAssistantDraftCommandValidator : AbstractValidator<UpdateClassAssistantDraftCommand>
{
    [GeneratedRegex(@"^\d{2}:\d{2}-\d{2}:\d{2}$")]
    private static partial Regex SlotPattern();

    [GeneratedRegex(@"^(program|course):[0-9]{1,18}\z")]
    private static partial Regex ExistingPattern();

    [GeneratedRegex(@"^(course|class)\z")]
    private static partial Regex BackToStepPattern();

    /// <summary>Reads "HH:mm-HH:mm"; null when malformed or the end is not after the start.</summary>
    internal static (TimeOnly Start, TimeOnly End)? ParseSlot(string? value)
    {
        if (value is null || !SlotPattern().IsMatch(value)) return null;
        var parts = value.Split('-');
        if (!TimeOnly.TryParseExact(parts[0], "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var start)
            || !TimeOnly.TryParseExact(parts[1], "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var end)
            || end <= start) return null;
        return (start, end);
    }

    public UpdateClassAssistantDraftCommandValidator()
    {
        RuleFor(x => x.ConversationId).GreaterThan(0);
        RuleFor(x => x.ExpectedVersion).NotEqual(default(DateTimeOffset)).WithMessage("The conversation version is required.");
        RuleFor(x => x.Language).Must(language => language is "vi" or "en").WithMessage("Language must be \"vi\" or \"en\".");
        RuleFor(x => x.Edit).NotNull().DependentRules(() =>
        {
            RuleFor(x => x.Edit).Must(HasAnyChange)
                .WithMessage("Provide at least one field to change.");
            RuleFor(x => x.Edit.Name)
                .Must(name => name is null || name.Trim().Length <= ClassAssistantLimits.MaxNameLength)
                .WithMessage($"The class name cannot be longer than {ClassAssistantLimits.MaxNameLength} characters.");
            RuleFor(x => x.Edit.ProgramName)
                .Must(name => name is null || name.Trim().Length <= ClassAssistantLimits.MaxNameLength)
                .WithMessage($"The program name cannot be longer than {ClassAssistantLimits.MaxNameLength} characters.");
            RuleFor(x => x.Edit.NewCourseName)
                .Must(name => name is null || name.Trim().Length <= ClassAssistantLimits.MaxNameLength)
                .WithMessage($"The course name cannot be longer than {ClassAssistantLimits.MaxNameLength} characters.");
            RuleFor(x => x.Edit.CreateProgram)
                .Must(name => name is null || name.Trim().Length <= ClassAssistantLimits.MaxNameLength)
                .WithMessage($"The program name cannot be longer than {ClassAssistantLimits.MaxNameLength} characters.");
            RuleFor(x => x.Edit.CreateCourse)
                .Must(name => name is null || name.Trim().Length <= ClassAssistantLimits.MaxNameLength)
                .WithMessage($"The course name cannot be longer than {ClassAssistantLimits.MaxNameLength} characters.");
            RuleFor(x => x.Edit.ProgramEndDate)
                .Must((x, end) => end >= x.Edit.ProgramStartDate)
                .When(x => x.Edit.ProgramStartDate.HasValue && x.Edit.ProgramEndDate.HasValue)
                .WithMessage("The program end date cannot be before the start date.");
            RuleFor(x => x.Edit.CourseLevel)
                .IsInEnum().When(x => x.Edit.CourseLevel.HasValue)
                .WithMessage("The course level is not valid.");
            RuleFor(x => x.Edit.UseExisting)
                .Must(value => value is not null && ExistingPattern().IsMatch(value)).When(x => x.Edit.UseExisting is not null)
                .WithMessage("UseExisting must look like program:12 or course:7.");
            RuleFor(x => x.Edit.BackToStep)
                .Must(value => value is not null && BackToStepPattern().IsMatch(value)).When(x => x.Edit.BackToStep is not null)
                .WithMessage("BackToStep must be course or class.");
            RuleFor(x => x.Edit)
                .Must(edit => !(edit.ContinueNext && edit.Finish))
                .WithMessage("Choose either yes or no, not both.");
            RuleFor(x => x.Edit.Capacity)
                .InclusiveBetween(1, ClassAssistantLimits.MaxCapacity).When(x => x.Edit.Capacity.HasValue)
                .WithMessage($"Capacity must be between 1 and {ClassAssistantLimits.MaxCapacity}.");
            RuleFor(x => x.Edit.Slots)
                .Must(slots => slots is null || slots.All(slot => slot is not null && slot.End > slot.Start))
                .WithMessage("Every slot must end after it starts.");
            RuleFor(x => x.Edit.Slots)
                .Must(slots => slots is null || slots.All(slot => slot is null || Enum.IsDefined(slot.Day)))
                .WithMessage("Every slot must have a valid weekday.");
            RuleFor(x => x.Edit.ApplySlot)
                .Must(slot => ParseSlot(slot) is not null).When(x => x.Edit.ApplySlot is not null)
                .WithMessage("The time slot must look like 19:00-21:00 and end after it starts.");
        });
    }

    internal static bool HasAnyChange(Helix.Application.Features.ClassAssistant.DTOs.ClassAssistantDraftEdit edit) =>
        edit.CourseId.HasValue || edit.Name is not null || edit.StartDate.HasValue || edit.EndDate.HasValue
        || edit.Slots is not null || edit.MentorId.HasValue || edit.MentorDeferred.HasValue || edit.Capacity.HasValue
        || edit.ReaskCourse || edit.ReaskMentor || edit.ApplySlot is not null
        || edit.ProgramId.HasValue || edit.ProgramName is not null || edit.ProgramStartDate.HasValue || edit.ProgramEndDate.HasValue
        || edit.NewCourseName is not null || edit.CourseLevel.HasValue || edit.CreateProgram is not null || edit.CreateCourse is not null
        || edit.UseExisting is not null || edit.ReaskProgram || edit.ContinueNext || edit.Finish
        || edit.BrowsePrograms || edit.BackToStep is not null;
}
