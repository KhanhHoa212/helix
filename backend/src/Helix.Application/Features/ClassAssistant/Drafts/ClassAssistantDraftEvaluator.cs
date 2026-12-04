using System.Globalization;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using static Helix.Application.Features.ClassAssistant.Drafts.AssistantDraftParts;

namespace Helix.Application.Features.ClassAssistant.Drafts;

/// <summary>
/// Resolves a draft against the database and checks every rule the manual flow checks. The confirm command
/// bypasses CreateClassCommandValidator, so the validator's rules live here too.
/// Created by the handlers (`new ClassAssistantDraftEvaluator(context, clock)`); it is not registered in DI.
/// </summary>
public sealed class ClassAssistantDraftEvaluator(IApplicationDbContext context, IDateTimeService clock)
{
    public sealed record MentorInfo(long Id, string FullName);

    public async Task<DraftEvaluation> EvaluateAsync(ClassAssistantDraft draft, string language, CancellationToken ct,
        AssistantCatalog? catalog = null)
    {
        var issues = new List<DraftIssue>();
        var choices = new List<DraftChoice>();
        var missing = new List<DraftField>();

        catalog ??= await AssistantCatalog.LoadAsync(context, ct);
        var courses = catalog.OpenCourses;
        var openPrograms = catalog.OpenPrograms;
        var programs = openPrograms.Count > 0 ? openPrograms : DerivePrograms(courses);
        var timetable = catalog.Timetable;

        // 1. Course (optionally narrowed or browsed by program)
        (draft, var course, var selectedProgramName, var coursesInSelectedProgram, var hasRelatedCourses) =
            await ResolveCourseAsync(draft, courses, programs, language, issues, choices, ct);
        if (course is null) missing.Add(DraftField.Course);

        // 2. Weekly schedule
        var scheduleOk = ResolveSchedule(ref draft, timetable, issues, choices, missing);

        // 3. Dates
        var datesValid = CheckDates(draft, course, scheduleOk, language, issues, choices, missing);
        var ready = course is not null && scheduleOk && datesValid;

        // 4. Keep choices focused on the current priority step so unrelated buttons never pile up.
        if (course is null)
            choices.RemoveAll(c => c.Field == "slot");

        // 5. Name and capacity
        draft = await ResolveNameAsync(draft, course, language, issues, ct);
        if (draft.Capacity is { } capacity && (capacity < 1 || capacity > ClassAssistantLimits.MaxCapacity))
            issues.Add(Issue(DraftIssueCodes.CapacityOutOfRange, true, ("capacity", capacity.ToString(CultureInfo.InvariantCulture))));

        // 6. Mentor: full availability check once course, schedule and dates are ready;
        //    before that, silently resolve only if unique, otherwise keep PendingMentorText without flooding buttons/errors.
        string? mentorName = null;
        string? pendingMentorText = null;
        var askMentor = false;
        if (ready)
        {
            (draft, mentorName, askMentor) = await EvaluateMentorAsync(draft, course!, language, issues, choices, ct, catalog);
            if (mentorName is null && !draft.MentorDeferred && !string.IsNullOrWhiteSpace(draft.MentorText))
                pendingMentorText = draft.MentorText;
        }
        else if (draft.MentorId is { } chosenId)
        {
            mentorName = await LoadActiveMentorNameAsync(context, chosenId, ct);
        }
        else if (!draft.MentorDeferred && !string.IsNullOrWhiteSpace(draft.MentorText))
        {
            (draft, mentorName, pendingMentorText) = await EvaluateMentorEarlyAsync(draft, ct, catalog);
        }

        var canConfirm = missing.Count == 0 && !issues.Any(i => i.Blocking);
        int? preview = null;
        if (canConfirm)
            preview = ClassAssistantSchedule.CountSessions(draft.StartDate!.Value, draft.EndDate!.Value,
                draft.Slots!.Select(s => (s.Day, s.Start!.Value)));

        var labels = new ResolvedDraftLabels(
            course?.CourseName,
            course?.ProgramName ?? selectedProgramName,
            course?.ProgramStart,
            course?.ProgramEnd,
            mentorName,
            timetable,
            selectedProgramName,
            coursesInSelectedProgram,
            courses.Count,
            programs.Count,
            pendingMentorText,
            hasRelatedCourses);
        return new DraftEvaluation(draft, missing, issues, choices, askMentor, canConfirm, preview, labels);
    }

    private static List<AssistantProgramOption> DerivePrograms(IReadOnlyList<AssistantCourseOption> courses) =>
        courses.Where(c => c.ProgramId > 0 || !string.IsNullOrWhiteSpace(c.ProgramName))
            .GroupBy(c => (c.ProgramId, c.ProgramName))
            .Select(g => new AssistantProgramOption(g.Key.ProgramId, g.Key.ProgramName, DateTimeOffset.MinValue,
                g.First().ProgramStart, g.First().ProgramEnd))
            .OrderBy(p => p.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(p => p.Id)
            .ToList();

    private async Task<(ClassAssistantDraft Draft, AssistantCourseOption? Course, string? SelectedProgramName, int? CoursesInProgram, bool HasRelated)>
        ResolveCourseAsync(ClassAssistantDraft draft, IReadOnlyList<AssistantCourseOption> courses,
            IReadOnlyList<AssistantProgramOption> programs, string language,
            List<DraftIssue> issues, List<DraftChoice> choices, CancellationToken ct)
    {
        AssistantCourseOption? course = null;
        if (draft.CourseId.HasValue)
        {
            var wantedId = draft.CourseId.Value;
            course = courses.FirstOrDefault(c => c.Id == wantedId);
            if (course is null)
            {
                issues.Add(Issue(DraftIssueCodes.CourseNotFound, true, ("text", draft.CourseText ?? string.Empty)));
                draft = draft with { CourseId = null };
            }
            else
            {
                return (draft with { BrowsePrograms = false }, course, null, null, false);
            }
        }

        string? selectedProgramName = null;
        int? coursesInProgram = null;
        var hasProgramFilter = draft.ProgramId.HasValue || !string.IsNullOrWhiteSpace(draft.ProgramText);

        if (draft.BrowsePrograms || hasProgramFilter)
        {
            var program = await ResolveProgramAsync(context, draft, programs, language, ClassAssistantLimits.MaxProgramChoices,
                addDefaultChoices: draft.BrowsePrograms, issues, choices, ct);
            if (draft.BrowsePrograms)
            {
                if (!draft.CourseCreated && programs.Count > 0)
                    choices.Add(NewCourseChoice(draft.CourseText, language));
                return (draft, null, null, null, false);
            }

            if (program is null)
                return (draft, null, null, null, false);

            draft = draft with { ProgramId = program.Id, ProgramText = null };
            selectedProgramName = program.Name;
            var scopedCourses = courses.Where(c => program.Id > 0 && c.ProgramId > 0
                ? c.ProgramId == program.Id
                : string.Equals(c.ProgramName, program.Name, StringComparison.OrdinalIgnoreCase)).ToList();
            coursesInProgram = scopedCourses.Count;

            if (scopedCourses.Count == 0)
            {
                issues.Add(Issue(DraftIssueCodes.NoCoursesInProgram, false, ("program", program.Name)));
                if (!draft.CourseCreated) choices.Add(NewCourseChoice(draft.CourseText, language));
                if (programs.Count > 1) choices.Add(BrowseProgramsChoice(language));
                return (draft, null, selectedProgramName, coursesInProgram, false);
            }

            (draft, course, var scopedRelated) = MatchCourseInPool(draft, scopedCourses, issues, choices);
            if (course is not null)
                return (draft with { BrowsePrograms = false }, course, selectedProgramName, coursesInProgram, false);

            AddCourseFallbackChoices(draft, scopedCourses, programs.Count, language, choices);
            return (draft, null, selectedProgramName, coursesInProgram, scopedRelated);
        }

        (draft, course, var hasRelated) = MatchCourseInPool(draft, courses, issues, choices);
        if (course is not null)
            return (draft with { BrowsePrograms = false }, course, null, null, false);

        if (courses.Count == 0)
        {
            issues.Add(Issue(DraftIssueCodes.NoOpenCourses, false));
            if (!draft.CourseCreated && programs.Count > 0) choices.Add(NewCourseChoice(draft.CourseText, language));
            if (!draft.ProgramCreated) choices.Add(NewProgramChoice(null, language));
            return (draft, null, null, null, false);
        }

        AddCourseFallbackChoices(draft, courses, programs.Count, language, choices);
        return (draft, null, null, null, hasRelated);
    }

    private static (ClassAssistantDraft Draft, AssistantCourseOption? Course, bool HasRelated) MatchCourseInPool(
        ClassAssistantDraft draft, IReadOnlyList<AssistantCourseOption> pool,
        List<DraftIssue> issues, List<DraftChoice> choices)
    {
        if (string.IsNullOrWhiteSpace(draft.CourseText)) return (draft, null, false);

        var matches = pool.Where(c => AssistantText.MatchesQuery(c.CourseName, draft.CourseText)).ToList();
        if (matches.Count == 1)
        {
            var matched = matches[0];
            return (draft with { CourseId = matched.Id, CourseText = null }, matched, false);
        }
        if (matches.Count > 1)
        {
            issues.Add(Issue(DraftIssueCodes.CourseAmbiguous, true, ("text", draft.CourseText!)));
            choices.AddRange(matches.Take(ClassAssistantLimits.MaxCourseChoices).Select(CourseChoice));
            return (draft, null, true);
        }

        var related = pool
            .Select(c => (Course: c, Score: AssistantText.MatchScore(c.CourseName, draft.CourseText)))
            .Where(x => x.Score > 0)
            .OrderByDescending(x => x.Score)
            .ThenBy(x => x.Course.CourseName.Length)
            .ThenBy(x => x.Course.Id)
            .Select(x => x.Course)
            .Take(4)
            .ToList();
        if (related.Count > 0)
        {
            choices.AddRange(related.Select(CourseChoice));
            return (draft, null, true);
        }

        if (!draft.NameIsTemplate && !string.IsNullOrWhiteSpace(draft.Name)
            && string.Equals(AssistantText.Fold(draft.Name), AssistantText.Fold(draft.CourseText), StringComparison.Ordinal))
        {
            // User named the class ("tạo lớp AI cơ bản"), not asserting a course with that exact name.
            // Keep related matches when any, and skip throwing a harsh CourseNotFound error.
            return (draft, null, false);
        }

        issues.Add(Issue(DraftIssueCodes.CourseNotFound, true, ("text", draft.CourseText!)));
        return (draft, null, false);
    }

    private static bool IsClassNameUsedAsCourseHint(ClassAssistantDraft draft) =>
        !draft.NameIsTemplate && !string.IsNullOrWhiteSpace(draft.Name)
        && string.Equals(AssistantText.Fold(draft.Name), AssistantText.Fold(draft.CourseText), StringComparison.Ordinal);

    private static void AddCourseFallbackChoices(ClassAssistantDraft draft, IReadOnlyList<AssistantCourseOption> pool,
        int openProgramCount, string language, List<DraftChoice> choices)
    {
        if (!choices.Any(c => c.Field == "course"))
        {
            var hint = !draft.NameIsTemplate && !string.IsNullOrWhiteSpace(draft.Name)
                ? draft.Name
                : draft.CourseText;
            IEnumerable<AssistantCourseOption> ordered = string.IsNullOrWhiteSpace(hint)
                ? pool
                : pool.OrderByDescending(c => AssistantText.MatchScore(c.CourseName, hint));
            choices.AddRange(ordered.Take(ClassAssistantLimits.MaxCourseChoices).Select(CourseChoice));
        }
        if (openProgramCount > 1)
            choices.Add(BrowseProgramsChoice(language));
        if (!draft.CourseCreated)
            choices.Add(NewCourseChoice(IsClassNameUsedAsCourseHint(draft) ? null : draft.CourseText, language));
    }

    internal static bool ResolveSchedule(ref ClassAssistantDraft draft, AssistantTimetable timetable,
        List<DraftIssue> issues, List<DraftChoice> choices, List<DraftField> missing)
    {
        var incomplete = draft.Slots is null || draft.Slots.Count == 0;
        var invalid = false;
        var resolved = new List<DraftSlot>();
        var reportedMismatch = new HashSet<(TimeOnly, TimeOnly?)>();

        foreach (var original in draft.Slots ?? [])
        {
            var slot = original;
            if (!Enum.IsDefined(slot.Day))
            {
                invalid = true;
                issues.Add(Issue(DraftIssueCodes.ScheduleInvalid, true, ("reason", ScheduleInvalidReasons.Invalid)));
                resolved.Add(slot);
                continue;
            }
            if (slot.Start is null)
            {
                incomplete = true;
                if (slot.PartOfDay is { } part)
                    foreach (var candidate in timetable.Slots.Where(t => ClassAssistantSchedule.PartOf(t.StartTime) == part))
                        AddSlotChoice(choices, candidate);
                resolved.Add(slot);
                continue;
            }

            if (slot.End is null)
            {
                var starting = timetable.Slots.Where(t => t.StartTime == slot.Start).ToList();
                if (starting.Count == 1)
                {
                    slot = slot with { End = starting[0].EndTime };
                }
                else
                {
                    incomplete = true;
                    if (starting.Count == 0 && timetable.IsConfigured && reportedMismatch.Add((slot.Start.Value, null)))
                        ReportSlotNotInTimetable(slot, timetable, issues, choices);
                    resolved.Add(slot);
                    continue;
                }
            }

            if (slot.End <= slot.Start)
            {
                invalid = true;
                issues.Add(Issue(DraftIssueCodes.ScheduleInvalid, true,
                    ("reason", ScheduleInvalidReasons.EndNotAfterStart), ("day", slot.Day.ToString()),
                    ("start", $"{slot.Start:HH\\:mm}"), ("end", $"{slot.End:HH\\:mm}")));
            }
            else if (timetable.IsConfigured
                && !timetable.Slots.Any(t => t.StartTime == slot.Start && t.EndTime == slot.End))
            {
                incomplete = true;
                if (reportedMismatch.Add((slot.Start.Value, slot.End)))
                    ReportSlotNotInTimetable(slot, timetable, issues, choices);
            }
            resolved.Add(slot);
        }

        if (draft.Slots is not null) draft = draft with { Slots = resolved };
        if (incomplete) missing.Add(DraftField.Schedule);
        if (incomplete || invalid) return false;

        // Every slot is complete: apply the validator rules of the manual flow.
        var domain = resolved.Select(s => new ClassScheduleSlot(s.Day, s.Start!.Value, s.End!.Value)).ToList();
        if (domain.Count > ClassAssistantLimits.MaxWeeklySlots)
        {
            issues.Add(Issue(DraftIssueCodes.ScheduleInvalid, true,
                ("reason", ScheduleInvalidReasons.TooManySlots), ("max", ClassAssistantLimits.MaxWeeklySlots.ToString(CultureInfo.InvariantCulture))));
            return false;
        }
        // Checked here so the Vietnamese sentence ScheduleFormatter throws for an overlap never reaches an English reply.
        var overlapping = domain.FirstOrDefault(a => domain.Any(b => !ReferenceEquals(a, b) && ScheduleFormatter.DoSlotsConflict(a, b)));
        if (overlapping is not null)
        {
            issues.Add(Issue(DraftIssueCodes.ScheduleInvalid, true,
                ("reason", ScheduleInvalidReasons.OverlappingSlots), ("day", overlapping.DayOfWeek.ToString())));
            return false;
        }
        try
        {
            ScheduleFormatter.ValidateSlots(domain);
        }
        catch (ArgumentException exception)
        {
            issues.Add(Issue(DraftIssueCodes.ScheduleInvalid, true,
                ("reason", ScheduleInvalidReasons.Invalid), ("detail", exception.Message)));
            return false;
        }
        if ((ScheduleFormatter.FormatSchedulePattern(domain)?.Length ?? 0) > ClassAssistantLimits.MaxScheduleSummaryLength)
        {
            issues.Add(Issue(DraftIssueCodes.ScheduleInvalid, true,
                ("reason", ScheduleInvalidReasons.SummaryTooLong),
                ("max", ClassAssistantLimits.MaxScheduleSummaryLength.ToString(CultureInfo.InvariantCulture))));
            return false;
        }
        return true;
    }

    private static void ReportSlotNotInTimetable(DraftSlot slot, AssistantTimetable timetable,
        List<DraftIssue> issues, List<DraftChoice> choices)
    {
        var nearest = timetable.Slots
            .OrderBy(t => Math.Abs((t.StartTime.ToTimeSpan() - slot.Start!.Value.ToTimeSpan()).Ticks))
            .ThenBy(t => t.StartTime).FirstOrDefault();
        var args = new List<(string, string)>
        {
            ("start", $"{slot.Start:HH\\:mm}"),
            ("end", slot.End is null ? string.Empty : $"{slot.End:HH\\:mm}")
        };
        if (nearest is not null)
        {
            args.Add(("suggestion", $"{nearest.StartTime:HH\\:mm}–{nearest.EndTime:HH\\:mm}"));
            AddSlotChoice(choices, nearest);
        }
        issues.Add(Issue(DraftIssueCodes.SlotNotInTimetable, true, args.ToArray()));
    }

    private static void AddSlotChoice(List<DraftChoice> choices, TimetableSlot slot)
    {
        var value = $"{slot.StartTime:HH\\:mm}-{slot.EndTime:HH\\:mm}";
        if (choices.Any(c => c.Field == "slot" && c.Value == value)) return;
        choices.Add(new DraftChoice("slot", value, $"{slot.StartTime:HH\\:mm}–{slot.EndTime:HH\\:mm}"));
    }

    internal bool CheckDates(ClassAssistantDraft draft, AssistantCourseOption? course, bool scheduleOk,
        string language, List<DraftIssue> issues, List<DraftChoice> choices, List<DraftField> missing)
    {
        var english = string.Equals(language, "en", StringComparison.OrdinalIgnoreCase);
        var present = draft.StartDate.HasValue && draft.EndDate.HasValue;
        if (!present) missing.Add(DraftField.Dates);

        var programHasDates = course?.ProgramStart.HasValue == true && course.ProgramEnd.HasValue;
        if (course is not null && !programHasDates)
            issues.Add(Issue(DraftIssueCodes.ProgramDatesMissing, true, ("program", course.ProgramName)));
        if (!present) return false;

        var valid = true;
        if (draft.EndDate < draft.StartDate)
        {
            issues.Add(Issue(DraftIssueCodes.EndBeforeStart, true));
            valid = false;
        }
        if (course is not null && !programHasDates) valid = false;
        if (valid && programHasDates
            && !AcademicPeriodPolicy.IsWithinProgram(draft.StartDate, draft.EndDate, course!.ProgramStart, course.ProgramEnd))
        {
            issues.Add(Issue(DraftIssueCodes.DatesOutsideProgram, true,
                ("programStart", $"{course.ProgramStart:dd/MM/yyyy}"), ("programEnd", $"{course.ProgramEnd:dd/MM/yyyy}")));
            AddSuggestedDatesChoices(draft, course.ProgramStart!.Value, course.ProgramEnd!.Value, english, choices);
            valid = false;
        }

        if (valid && scheduleOk)
        {
            var slots = draft.Slots!.Select(s => (s.Day, s.Start!.Value)).ToList();
            var first = ClassAssistantSchedule.FirstSession(draft.StartDate!.Value, draft.EndDate!.Value, slots);
            if (first is null)
            {
                issues.Add(Issue(DraftIssueCodes.NoSessionsInPeriod, true));
                valid = false;
            }
            else
            {
                var (today, time) = AcademicDeliveryPolicy.LocalTime(clock.UtcNow);
                if (first.Value.Date < today || first.Value.Date == today && first.Value.Start <= time)
                {
                    issues.Add(Issue(DraftIssueCodes.SessionsInPast, true,
                        ("date", $"{first.Value.Date:dd/MM/yyyy}"), ("time", $"{first.Value.Start:HH\\:mm}")));
                    if (course?.ProgramStart is { } pStart && course.ProgramEnd is { } pEnd)
                        AddSuggestedDatesChoices(draft, pStart, pEnd, english, choices);
                    valid = false;
                }
            }
        }
        return valid;
    }

    private void AddSuggestedDatesChoices(ClassAssistantDraft draft, DateOnly programStart, DateOnly programEnd,
        bool english, List<DraftChoice> choices)
    {
        if (programEnd < programStart) return;
        var today = AcademicDeliveryPolicy.LocalTime(clock.UtcNow).Date;
        var minStart = programStart < today ? today : programStart;
        if (minStart > programEnd) return;

        var spanDays = Math.Max(1, (draft.EndDate!.Value.DayNumber - draft.StartDate!.Value.DayNumber));
        var suggestedStart = draft.StartDate.Value < minStart
            ? minStart
            : draft.StartDate.Value > programEnd ? minStart : draft.StartDate.Value;
        var candidateEnd = suggestedStart.AddDays(spanDays);
        var suggestedEnd = candidateEnd <= programEnd ? candidateEnd : programEnd;
        var label = $"{suggestedStart:dd/MM/yyyy} – {suggestedEnd:dd/MM/yyyy}";
        choices.Add(new DraftChoice("applyDates", $"{suggestedStart:yyyy-MM-dd}|{suggestedEnd:yyyy-MM-dd}",
            english ? $"Shift to {label}" : $"Đổi sang {label}"));

        if (suggestedStart != minStart || suggestedEnd != programEnd)
        {
            var fullLabel = $"{minStart:dd/MM/yyyy} – {programEnd:dd/MM/yyyy}";
            choices.Add(new DraftChoice("applyDates", $"{minStart:yyyy-MM-dd}|{programEnd:yyyy-MM-dd}",
                english ? $"Use program period ({fullLabel})" : $"Dùng kỳ CT ({fullLabel})"));
        }
    }

    internal async Task<ClassAssistantDraft> ResolveNameAsync(ClassAssistantDraft draft, AssistantCourseOption? course,
        string language, List<DraftIssue> issues, CancellationToken ct)
    {
        var custom = !draft.NameIsTemplate && !string.IsNullOrWhiteSpace(draft.Name);
        // No course yet: show CourseText as a tentative name if typed, otherwise clear stale template names.
        if (!custom && course is null)
        {
            if (!draft.NameDeferred && !string.IsNullOrWhiteSpace(draft.CourseText))
                return draft with { Name = draft.CourseText.Trim(), NameIsTemplate = true };
            return draft.NameIsTemplate ? draft with { Name = null } : draft;
        }

        List<string> existing = [];
        if (course is not null && course.Id > 0 && context.Classes is not null)
            existing = await context.Classes.AsNoTracking().Where(c => c.CourseId == course.Id)
                .Select(c => c.Name).ToListAsync(ct);

        if (custom)
        {
            var name = draft.Name!.Trim();
            if (name.Length > ClassAssistantLimits.MaxNameLength)
                issues.Add(Issue(DraftIssueCodes.NameInvalid, true, ("max", ClassAssistantLimits.MaxNameLength.ToString(CultureInfo.InvariantCulture))));
            else if (existing.Any(n => string.Equals(n?.Trim(), name, StringComparison.OrdinalIgnoreCase)))
                issues.Add(Issue(DraftIssueCodes.DuplicateClassName, false, ("name", name)));
            return draft with { Name = name };
        }

        return draft with
        {
            Name = ClassAssistantNaming.TemplateName(course!.CourseName, existing, language),
            NameIsTemplate = true
        };
    }

    internal async Task<(ClassAssistantDraft Draft, string? MentorName, bool AskMentor)> EvaluateMentorAsync(
        ClassAssistantDraft draft, AssistantCourseOption course, string language,
        List<DraftIssue> issues, List<DraftChoice> choices, CancellationToken ct,
        AssistantCatalog? catalog = null)
    {
        catalog ??= new AssistantCatalog(context, [], [], new AssistantTimetable([], false));
        var start = draft.StartDate!.Value;
        var end = draft.EndDate!.Value;
        var slots = draft.Slots!.Select(s => new ClassScheduleSlot(s.Day, s.Start!.Value, s.End!.Value)).ToList();

        var availability = await MentorAvailability.LoadAsync(catalog, start, end, slots, course.ProgramStatus, ct);
        var mentors = availability.Mentors;
        string? ConflictOf(long mentorId) => availability.ConflictOf(mentorId);
        IEnumerable<MentorInfo> FreeMentors(IEnumerable<MentorInfo> source) => availability.FreeMentors(source)
            .Take(ClassAssistantLimits.MaxMentorSuggestions);
        void AddMentorChoices(IEnumerable<MentorInfo> source)
        {
            choices.AddRange(FreeMentors(source).Select(m =>
                new DraftChoice("mentor", m.Id.ToString(CultureInfo.InvariantCulture), m.FullName)));
            if (!choices.Any(c => c.Field == "mentorLater"))
                choices.Add(MentorLaterChoice(language));
        }

        var showFree = false;
        if (draft.MentorId is null && !draft.MentorDeferred && !string.IsNullOrWhiteSpace(draft.MentorText))
        {
            var matches = FindMentorsByText(mentors, draft.MentorText!);
            if (matches.Count == 1)
            {
                draft = draft with { MentorId = matches[0].Id, MentorText = null };
            }
            else if (matches.Count > 1)
            {
                issues.Add(Issue(DraftIssueCodes.MentorAmbiguous, true, ("text", draft.MentorText!)));
                AddMentorChoices(matches);
            }
            else
            {
                issues.Add(Issue(DraftIssueCodes.MentorNotFound, true, ("text", draft.MentorText!)));
                showFree = true;
            }
        }

        string? mentorName = null;
        if (draft.MentorId is { } chosenId)
        {
            var chosen = mentors.FirstOrDefault(m => m.Id == chosenId);
            if (chosen is null)
            {
                issues.Add(Issue(DraftIssueCodes.MentorNotFound, true, ("text", chosenId.ToString(CultureInfo.InvariantCulture))));
                showFree = true;
            }
            else
            {
                mentorName = chosen.FullName;
                var reason = ConflictOf(chosenId);
                if (reason is not null)
                {
                    issues.Add(Issue(DraftIssueCodes.MentorConflict, true, ("mentor", chosen.FullName), ("detail", reason)));
                    showFree = true;
                }
            }
        }

        var askMentor = draft.MentorId is null && !draft.MentorDeferred && !draft.MentorAsked;
        if ((askMentor || showFree) && !choices.Any(c => c.Field == "mentorLater"))
            AddMentorChoices(mentors);
        return (draft, mentorName, askMentor);
    }

    internal async Task<(ClassAssistantDraft Draft, string? MentorName, string? PendingMentorText)> EvaluateMentorEarlyAsync(
        ClassAssistantDraft draft, CancellationToken ct, AssistantCatalog? catalog = null)
    {
        var mentors = await (catalog ?? new AssistantCatalog(context, [], [], new AssistantTimetable([], false))).GetActiveMentorsAsync(ct);
        var matches = FindMentorsByText(mentors, draft.MentorText!);
        if (matches.Count == 1)
            return (draft with { MentorId = matches[0].Id, MentorText = null }, matches[0].FullName, null);
        return (draft, null, draft.MentorText);
    }

    internal static List<MentorInfo> FindMentorsByText(IEnumerable<MentorInfo> mentors, string text)
    {
        var tokens = AssistantText.NameTokens(text);
        return tokens.Count == 0
            ? []
            : mentors.Where(m =>
            {
                var words = AssistantText.Words(m.FullName);
                return tokens.All(words.Contains);
            }).ToList();
    }

    private static DraftChoice MentorLaterChoice(string language) => new("mentorLater", string.Empty,
        string.Equals(language, "en", StringComparison.OrdinalIgnoreCase) ? "Later" : "Để sau");

    private static DraftChoice CourseChoice(AssistantCourseOption course) =>
        new("course", course.Id.ToString(CultureInfo.InvariantCulture), $"{course.CourseName} · {course.ProgramName}");
}
