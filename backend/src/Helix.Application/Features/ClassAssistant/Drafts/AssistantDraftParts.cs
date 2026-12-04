using System.Globalization;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Drafts;

/// <summary>Small builders and resolvers shared by the three evaluators: issues, choice buttons, and program lookup.</summary>
internal static class AssistantDraftParts
{
    public static DraftIssue Issue(string code, bool blocking, params (string Key, string Value)[] args) =>
        new(code, args.ToDictionary(a => a.Key, a => a.Value), blocking);

    private static bool English(string language) => string.Equals(language, "en", StringComparison.OrdinalIgnoreCase);

    public static DraftChoice ProgramChoice(AssistantProgramOption program) =>
        new("program", program.Id.ToString(CultureInfo.InvariantCulture), program.Name);

    /// <summary>Goes up one step: create a program. An empty name means "I will ask for it next".</summary>
    public static DraftChoice NewProgramChoice(string? name, string language)
    {
        var text = name?.Trim() ?? string.Empty;
        var label = text.Length == 0
            ? (English(language) ? "Create a new program" : "Tạo chương trình mới")
            : English(language) ? $"Create new program \"{text}\"" : $"Tạo chương trình mới \"{text}\"";
        return new DraftChoice("newProgram", text, label);
    }

    public static DraftChoice NewCourseChoice(string? name, string language)
    {
        var text = name?.Trim() ?? string.Empty;
        var label = text.Length == 0
            ? (English(language) ? "Create a new course" : "Tạo khóa học mới")
            : English(language) ? $"Create new course \"{text}\"" : $"Tạo khóa mới \"{text}\"";
        return new DraftChoice("newCourse", text, label);
    }

    public static DraftChoice BrowseProgramsChoice(string language) =>
        new("browsePrograms", string.Empty,
            English(language) ? "Browse by program" : "Chọn theo chương trình");

    public static DraftChoice BackToExistingChoice(DraftTarget target, string language) => target switch
    {
        DraftTarget.Course => new("backToStep", "course",
            English(language) ? "← Back to existing programs" : "← Quay lại chọn chương trình có sẵn"),
        _ => new("backToStep", "class",
            English(language) ? "← Back to existing courses" : "← Quay lại chọn khóa có sẵn")
    };

    public static IEnumerable<DraftChoice> LevelChoices(string language)
    {
        foreach (var level in new[] { CourseLevel.Beginner, CourseLevel.Elementary, CourseLevel.Intermediate })
            yield return new DraftChoice("level", level.ToString(), LevelLabel(level, language));
    }

    public static string LevelLabel(CourseLevel level, string language) => level switch
    {
        CourseLevel.Beginner => English(language) ? "Beginner" : "Nhập môn",
        CourseLevel.Elementary => English(language) ? "Elementary" : "Sơ cấp",
        _ => English(language) ? "Intermediate" : "Trung cấp"
    };

    public static DraftChoice UseExistingProgramChoice(long id, string language) =>
        new("useExisting", $"program:{id.ToString(CultureInfo.InvariantCulture)}",
            English(language) ? "Use the existing program" : "Dùng chương trình đã có");

    public static DraftChoice UseExistingCourseChoice(long id, string language) =>
        new("useExisting", $"course:{id.ToString(CultureInfo.InvariantCulture)}",
            English(language) ? "Use the existing course" : "Dùng khóa đã có");

    public static Task<string?> LoadActiveMentorNameAsync(IApplicationDbContext context, long mentorId, CancellationToken ct) =>
        context.Users is null
            ? Task.FromResult<string?>(null)
            : context.Users.AsNoTracking()
                .Where(u => u.Id == mentorId && u.Role == UserRole.Mentor && u.Status == UserStatus.Active)
                .Select(u => u.FullName)
                .FirstOrDefaultAsync(ct);

    public static async Task<AssistantProgramOption?> ResolveProgramAsync(
        IApplicationDbContext context,
        ClassAssistantDraft draft,
        IReadOnlyList<AssistantProgramOption> programs,
        string language,
        int maxChoices,
        bool addDefaultChoices,
        List<DraftIssue> issues,
        List<DraftChoice> choices,
        CancellationToken ct)
    {
        void AddButtons(IEnumerable<AssistantProgramOption> source) =>
            choices.AddRange(source.Take(maxChoices).Select(ProgramChoice));

        if (draft.ProgramId.HasValue)
        {
            var wantedId = draft.ProgramId.Value;
            var found = programs.FirstOrDefault(p => p.Id == wantedId);
            if (found is not null) return found;

            var status = context.Programs is null
                ? null
                : await context.Programs.AsNoTracking()
                    .Where(p => p.Id == wantedId)
                    .Select(p => (ProgramStatus?)p.Status)
                    .FirstOrDefaultAsync(ct);
            issues.Add(status is null
                ? Issue(DraftIssueCodes.ProgramNotFound, true, ("text", draft.ProgramText ?? string.Empty))
                : Issue(DraftIssueCodes.ProgramClosed, true));
            AddButtons(programs);
            if (!draft.ProgramCreated) choices.Add(NewProgramChoice(draft.ProgramText, language));
            return null;
        }

        if (!string.IsNullOrWhiteSpace(draft.ProgramText))
        {
            var matches = programs.Where(p => AssistantText.MatchesQuery(p.Name, draft.ProgramText)).ToList();
            if (matches.Count == 1) return matches[0];

            if (matches.Count > 1)
            {
                issues.Add(Issue(DraftIssueCodes.ProgramAmbiguous, true, ("text", draft.ProgramText!)));
                AddButtons(matches);
            }
            else
            {
                issues.Add(Issue(DraftIssueCodes.ProgramNotFound, true, ("text", draft.ProgramText!)));
                AddButtons(programs);
            }
            if (!draft.ProgramCreated) choices.Add(NewProgramChoice(draft.ProgramText, language));
            return null;
        }

        if (addDefaultChoices)
        {
            AddButtons(programs);
            if (!draft.ProgramCreated) choices.Add(NewProgramChoice(null, language));
        }
        return null;
    }
}
