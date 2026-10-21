using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Features.Submissions;

internal static class SubmissionAnswerText
{
    public static string Format(IReadOnlyList<ExerciseQuestionDto> questions, IReadOnlyList<ExerciseAnswerDto> answers)
    {
        var values = answers.ToDictionary(a => a.QuestionId, a => a.Value, StringComparer.Ordinal);
        return string.Join("\n\n", questions.Select((question, index) =>
        {
            var value = values.GetValueOrDefault(question.Id, "");
            // Display only the student's choices, never accepted answers or explanations.
            var display = question.Kind switch
            {
                "FillBlank" => string.Join("; ", value.Split('\n').Select((answer, blank) => $"Blank {blank + 1}: {answer}")),
                "MultipleChoice" => string.Join("; ", value.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
                    .Select(id => question.Options.FirstOrDefault(option => option.Id == id)?.Text ?? id)),
                _ => question.Options.FirstOrDefault(option => option.Id == value)?.Text ?? value
            };
            return $"{index + 1}. {question.Prompt}\nAnswer: {display}";
        }));
    }

    public static string? ForRead(string? text, string? answersJson, string? draftJson)
    {
        if (answersJson is null || draftJson is null) return text;
        var questions = ExerciseJson.Draft(draftJson).Questions;
        // Also expand legacy multi-choice submissions, without rewriting stored work.
        return questions.Any(question => question.Kind == "MultipleChoice")
            ? Format(questions, ExerciseJson.Read<List<ExerciseAnswerDto>>(answersJson))
            : text;
    }
}
