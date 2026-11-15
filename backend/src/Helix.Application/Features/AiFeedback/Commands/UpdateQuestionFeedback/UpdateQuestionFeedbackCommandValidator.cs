using System.Text.Json;
using FluentValidation;
using Helix.Application.Features.AiFeedback.DTOs;

namespace Helix.Application.Features.AiFeedback.Commands.UpdateQuestionFeedback;

public class UpdateQuestionFeedbackCommandValidator : AbstractValidator<UpdateQuestionFeedbackCommand>
{
    private const int MaxJsonSizeBytes = 64 * 1024; // 64 KB
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public UpdateQuestionFeedbackCommandValidator()
    {
        RuleFor(x => x.AssignmentId)
            .GreaterThan(0)
            .WithMessage("AssignmentId must be greater than 0.");

        RuleFor(x => x.QuestionId)
            .NotEmpty()
            .WithMessage("QuestionId is required.");

        RuleFor(x => x.ContentJson)
            .NotEmpty()
            .WithMessage("ContentJson is required.")
            .Must(content => content.Length <= MaxJsonSizeBytes)
            .WithMessage("ContentJson exceeds maximum size of 64KB.")
            .Must(BeValidQuestionExplanationJson)
            .WithMessage("ContentJson must be a valid explanation schema containing a non-empty explanation.");
    }

    private static bool BeValidQuestionExplanationJson(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Object)
            {
                return false;
            }

            var dto = JsonSerializer.Deserialize<QuestionExplanationDto>(json, JsonOptions);
            return dto != null && !string.IsNullOrWhiteSpace(dto.Explanation);
        }
        catch
        {
            return false;
        }
    }
}
