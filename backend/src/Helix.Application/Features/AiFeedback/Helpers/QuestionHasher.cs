using System.Security.Cryptography;
using System.Text;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Features.AiFeedback.Helpers;

public static class QuestionHasher
{
    public static string ComputeHash(ExerciseQuestionDto question)
    {
        var sb = new StringBuilder();
        sb.Append(question.Kind?.Trim().ToLowerInvariant()).Append('|');
        sb.Append(question.Prompt?.Trim()).Append('|');
        sb.Append(question.Context?.Trim()).Append('|');

        if (question.Options is { Count: > 0 })
        {
            var sortedOptions = question.Options
                .OrderBy(o => o.Id, StringComparer.Ordinal)
                .Select(o => $"{o.Id}:{o.Text?.Trim()}");
            sb.Append(string.Join(";", sortedOptions));
        }
        sb.Append('|');

        if (question.AcceptedAnswers is { Count: > 0 })
        {
            var sortedAnswers = question.AcceptedAnswers
                .Select(a => a?.Trim() ?? string.Empty)
                .OrderBy(a => a, StringComparer.Ordinal);
            sb.Append(string.Join(";", sortedAnswers));
        }

        var bytes = Encoding.UTF8.GetBytes(sb.ToString());
        var hashBytes = SHA256.HashData(bytes);
        return Convert.ToHexStringLower(hashBytes);
    }
}

