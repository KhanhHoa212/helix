using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.Prompts;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Full conversational AI Agent driven by Gemini Function Calling (<c>v1beta</c> <c>tools</c>).
/// The agent converses naturally with the coordinator across multiple turns, calls backend read/validate/draft tools
/// in-turn, preserves Gemini <c>thoughtSignature</c> metadata across hops, and relies on human confirmation before DB creation.
/// </summary>
public sealed class GeminiClassAssistantAgent(
    HttpClient client,
    IOptions<GeminiOptions> gemini,
    IOptions<AssistantOptions> assistant,
    ILogger<GeminiClassAssistantAgent>? logger = null,
    IAiUsageTracker? usageTracker = null) : IClassAssistantAgent
{
    private readonly IAiUsageTracker _usage = usageTracker ?? NullAiUsageTracker.Instance;

    public const string PromptVersion = ClassAssistantPrompt.AgentVersion;

    public static int MaxToolHops(AssistantOptions options) => Math.Clamp(options.MaxToolHops, 2, 8);

    public static TimeSpan Budget(AssistantOptions options) =>
        TimeSpan.FromSeconds(Math.Clamp(options.TimeoutSeconds, 10, 60));

    public static TimeSpan AttemptTimeout(AssistantOptions options) =>
        TimeSpan.FromSeconds(Math.Clamp(options.AttemptTimeoutSeconds, 5, 60));

    /// <summary>Test seam: replaces <see cref="AttemptTimeout(AssistantOptions)"/> so tests need not wait five seconds.</summary>
    internal TimeSpan? AttemptTimeoutOverride { get; init; }

    public bool IsConfigured => !string.IsNullOrWhiteSpace(gemini.Value.ApiKey)
        && GeminiClassAssistantInterpreter.Models(gemini.Value, assistant.Value).Count > 0;

    public Task<AssistantAgentResult> RunTurnAsync(
        AssistantAgentRequest request,
        IAssistantToolSession session,
        CancellationToken ct) =>
        _usage.TrackAsync(AiFeature.AcademicAssistant, ct, () => RunTrackedTurnAsync(request, session, ct),
            result => !result.Succeeded, result => result.ErrorCode);

    private async Task<AssistantAgentResult> RunTrackedTurnAsync(
        AssistantAgentRequest request,
        IAssistantToolSession session,
        CancellationToken ct)
    {
        var trace = new TurnTrace();
        var result = await RunTurnCoreAsync(request, session, trace, ct);
        LogTurn(result, trace);
        return result with { ToolsUsed = trace.Tools.ToArray() };
    }

    /// <summary>One line per turn, with no message text, tool arguments or names of people or records.</summary>
    private void LogTurn(AssistantAgentResult result, TurnTrace trace)
    {
        var outcome = !result.Succeeded ? "failed" : trace.StoppedWithDraft ? "stopped_with_draft" : "succeeded";
        logger?.LogInformation(
            "Class assistant agent turn: model={Model} hops={Hops} tools=[{Tools}] inputTokens={InputTokens} outputTokens={OutputTokens} "
            + "latencyMs={LatencyMs} outcome={Outcome} errorCode={ErrorCode}",
            result.Model, trace.Hops, string.Join(",", trace.Tools), result.InputTokens, result.OutputTokens, result.LatencyMs,
            outcome, result.ErrorCode ?? "none");
    }

    private async Task<AssistantAgentResult> RunTurnCoreAsync(
        AssistantAgentRequest request,
        IAssistantToolSession session,
        TurnTrace trace,
        CancellationToken ct)
    {
        var config = gemini.Value;
        var settings = assistant.Value;
        var models = GeminiClassAssistantInterpreter.Models(config, settings);
        if (string.IsNullOrWhiteSpace(config.ApiKey) || models.Count == 0)
        {
            return new AssistantAgentResult(
                false, null, session.State.CurrentDraft, session.State.LatestEvaluation,
                false, false, string.Empty, null, null, 0, AssistantErrorCodes.NotConfigured);
        }

        var clock = Stopwatch.StartNew();
        using var budget = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var budgetTotal = Budget(settings);
        budget.CancelAfter(budgetTotal);
        var attemptTimeout = AttemptTimeoutOverride ?? AttemptTimeout(settings);
        TimeSpan Remaining() => budgetTotal - clock.Elapsed;

        var systemInstruction = BuildSystemInstruction(request);
        var lastError = AssistantErrorCodes.Failed;
        var lastModel = models[0];
        var initialDraft = request.InitialDraft;

        // True when the answer (or the stop) came from a model other than the first one in the configured list.
        bool IsFallbackModel(string name)
        {
            for (var i = 0; i < models.Count; i++)
                if (string.Equals(models[i], name, StringComparison.Ordinal)) return i > 0;
            return false;
        }

        // Once a tool changed the draft, another model would start from a system instruction that describes the OLD draft.
        bool Mutated() => session.State.CurrentDraft != initialDraft
            || session.State.LatestEvaluation is not null
            || session.State.FinishedConversation;

        // Tools ran and the deterministic evaluator accepted their result: keep it and let the handler write the reply.
        AssistantAgentResult Stopped(string model, string error)
        {
            var mutated = Mutated();
            var evaluated = session.State.LatestEvaluation is not null;
            trace.StoppedWithDraft = evaluated;
            return new AssistantAgentResult(
                evaluated,
                null,
                session.State.CurrentDraft,
                session.State.LatestEvaluation,
                evaluated && session.State.FinishedConversation,
                evaluated && session.State.DraftReset,
                model,
                trace.InputTokens,
                trace.OutputTokens,
                (int)clock.ElapsedMilliseconds,
                evaluated ? null : error,
                mutated,
                trace.Hops,
                IsFallbackModel(model));
        }

        for (var index = 0; index < models.Count; index++)
        {
            var model = models[index];
            if (budget.IsCancellationRequested) break;
            lastModel = model;
            try
            {
                var outcome = await RunWithModelAsync(
                    model, request, session, systemInstruction, config, settings, trace, attemptTimeout, Remaining, budget.Token);
                if (outcome.Succeeded)
                {
                    return new AssistantAgentResult(
                        true,
                        outcome.ReplyText,
                        session.State.CurrentDraft,
                        session.State.LatestEvaluation,
                        session.State.FinishedConversation,
                        session.State.DraftReset,
                        model,
                        trace.InputTokens,
                        trace.OutputTokens,
                        (int)clock.ElapsedMilliseconds,
                        null,
                        Mutated(),
                        trace.Hops,
                        index > 0);
                }

                lastError = outcome.ErrorCode ?? AssistantErrorCodes.Failed;
                // Only fall back cleanly if no draft state has mutated on this model attempt.
                if (!outcome.TryNext || Mutated())
                    return Stopped(model, lastError);
            }
            catch (AttemptTimeoutException)
            {
                lastError = AssistantErrorCodes.Timeout;
                if (Mutated()) return Stopped(model, lastError);
                if (index + 1 < models.Count && !budget.IsCancellationRequested)
                {
                    logger?.LogWarning(
                        "Class assistant agent call to model {Model} exceeded the attempt timeout; trying {NextModel}.",
                        model, models[index + 1]);
                }
                else
                {
                    logger?.LogWarning("Class assistant agent call to model {Model} exceeded the attempt timeout.", model);
                }
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                // The whole turn budget ran out (a tool or a call was cut by it).
                logger?.LogWarning("Class assistant agent call to model {Model} timed out.", model);
                lastError = AssistantErrorCodes.Timeout;
                if (Mutated()) return Stopped(model, lastError);
            }
            catch (HttpRequestException ex)
            {
                logger?.LogWarning("Class assistant agent call to model {Model} failed: {ExceptionType}.", model, ex.GetType().Name);
                lastError = AssistantErrorCodes.Failed;
                if (Mutated()) return Stopped(model, lastError);
            }
        }

        return new AssistantAgentResult(
            false, null, session.State.CurrentDraft, session.State.LatestEvaluation,
            false, false, lastModel, trace.InputTokens, trace.OutputTokens, (int)clock.ElapsedMilliseconds, lastError, Mutated(),
            trace.Hops, IsFallbackModel(lastModel));
    }

    /// <summary>One model call used up its own time slice while the turn budget and the caller were still alive.</summary>
    private sealed class AttemptTimeoutException : Exception;

    /// <summary>
    /// Runs one Gemini HTTP call (send and read the body) under its own timeout: the shorter of the attempt timeout and what is
    /// left of the turn budget. Tools never run inside it.
    /// </summary>
    private static async Task<T> RunAttemptAsync<T>(
        TimeSpan attemptTimeout, Func<TimeSpan> remaining, CancellationToken turn, Func<CancellationToken, Task<T>> work)
    {
        using var attempt = CancellationTokenSource.CreateLinkedTokenSource(turn);
        var slice = remaining();
        attempt.CancelAfter(slice < attemptTimeout ? (slice > TimeSpan.Zero ? slice : TimeSpan.Zero) : attemptTimeout);
        try
        {
            return await work(attempt.Token);
        }
        catch (OperationCanceledException) when (attempt.IsCancellationRequested && !turn.IsCancellationRequested)
        {
            throw new AttemptTimeoutException();
        }
    }

    private sealed record ModelAttemptOutcome(
        bool Succeeded,
        bool TryNext,
        string? ReplyText,
        string? ErrorCode);

    /// <summary>
    /// What one turn used so far, across every hop and every model attempt: a hop that already answered is paid for even
    /// when a later hop times out or throws.
    /// </summary>
    private sealed class TurnTrace
    {
        private int _input;
        private int _output;
        private bool _hasTokens;

        public int Hops { get; private set; }
        public List<string> Tools { get; } = [];
        public bool StoppedWithDraft { get; set; }
        public int? InputTokens => _hasTokens ? _input : null;
        public int? OutputTokens => _hasTokens ? _output : null;

        public void CountHop() => Hops++;

        public void AddUsage(int? input, int? output)
        {
            if (input is { } i) { _input += i; _hasTokens = true; }
            if (output is { } o) { _output += o; _hasTokens = true; }
        }
    }

    private async Task<ModelAttemptOutcome> RunWithModelAsync(
        string model,
        AssistantAgentRequest request,
        IAssistantToolSession session,
        string systemInstruction,
        GeminiOptions config,
        AssistantOptions settings,
        TurnTrace trace,
        TimeSpan attemptTimeout,
        Func<TimeSpan> remaining,
        CancellationToken ct)
    {
        var contents = BuildInitialContents(request);
        var maxToolHops = MaxToolHops(settings);

        int? thinking = settings.ThinkingBudget >= 0 && model.StartsWith("gemini-2.5-flash", StringComparison.OrdinalIgnoreCase)
            ? Math.Min(settings.ThinkingBudget, 24576) : null;
        object generation = thinking is int b
            ? new { temperature = 0.25, thinkingConfig = new { thinkingBudget = b } }
            : new { temperature = 0.25 };

        for (var hop = 0; hop < maxToolHops; hop++)
        {
            trace.CountHop();
            if (request.Progress is { } progress)
                await progress.ReportAsync(AssistantProgressStep.Thinking(hop + 1), ct);
            using var message = new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent");
            message.Headers.Add("x-goog-api-key", config.ApiKey);
            message.Content = JsonContent.Create(new
            {
                systemInstruction = new { parts = new[] { new { text = systemInstruction } } },
                contents,
                tools = ToolDeclarations,
                generationConfig = generation
            });

            try
            {
                var (status, raw) = await RunAttemptAsync(attemptTimeout, remaining, ct, async attemptToken =>
                {
                    using var response = await client.SendAsync(message, attemptToken);
                    if (!response.IsSuccessStatusCode) return (response.StatusCode, (JsonDocument?)null);
                    var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(attemptToken), cancellationToken: attemptToken);
                    return (response.StatusCode, document);
                });
                if (raw is null)
                {
                    logger?.LogWarning("Class assistant agent call to model {Model} rejected: HTTP {StatusCode}.", model, (int)status);
                    var transient = status is HttpStatusCode.TooManyRequests or HttpStatusCode.NotFound || (int)status >= 500;
                    return new(false, transient, null, AssistantErrorCodes.Failed);
                }

                using var _ = raw;
                if (raw.RootElement.TryGetProperty("usageMetadata", out var usage))
                {
                    trace.AddUsage(
                        usage.TryGetProperty("promptTokenCount", out var p) && p.TryGetInt32(out var pt) ? pt : null,
                        usage.TryGetProperty("candidatesTokenCount", out var c) && c.TryGetInt32(out var ct2) ? ct2 : null);
                }

                var candidate = raw.RootElement.GetProperty("candidates")[0];
                if (candidate.TryGetProperty("finishReason", out var reason) && reason.GetString() is { } finish && finish != "STOP")
                {
                    logger?.LogWarning("Class assistant agent model {Model} stopped with finishReason {Reason}.", model, finish);
                    return new(false, false, null, AssistantErrorCodes.InvalidResult);
                }

                var content = candidate.GetProperty("content");
                var parts = content.GetProperty("parts");

                var functionCalls = new List<(string Name, JsonElement Args)>();
                var replyBuilder = new StringBuilder();

                foreach (var part in parts.EnumerateArray())
                {
                    if (part.TryGetProperty("thought", out var isThought) && isThought.ValueKind == JsonValueKind.True)
                        continue;

                    if (part.TryGetProperty("functionCall", out var call))
                    {
                        var fnName = call.TryGetProperty("name", out var n) && n.ValueKind == JsonValueKind.String
                            ? n.GetString() ?? string.Empty
                            : string.Empty;
                        var fnArgs = call.TryGetProperty("args", out var a)
                            ? a.Clone()
                            : JsonDocument.Parse("{}").RootElement;
                        if (!string.IsNullOrEmpty(fnName))
                            functionCalls.Add((fnName, fnArgs));
                    }
                    else if (part.TryGetProperty("text", out var textEl) && textEl.ValueKind == JsonValueKind.String)
                    {
                        replyBuilder.Append(textEl.GetString());
                    }
                }

                if (functionCalls.Count == 0)
                {
                    var replyText = replyBuilder.ToString().Trim();
                    if (string.IsNullOrWhiteSpace(replyText) && session.State.LatestEvaluation is null)
                    {
                        return new(false, false, null, AssistantErrorCodes.InvalidResult);
                    }
                    return new(true, false, string.IsNullOrWhiteSpace(replyText) ? null : replyText, null);
                }

                // Preserve the exact raw model content (including any thoughtSignature metadata) before appending tool outputs.
                contents.Add(content.Clone());

                var responseParts = new List<object>();
                foreach (var (fnName, fnArgs) in functionCalls)
                {
                    trace.Tools.Add(AssistantToolNames.Normalize(fnName));
                    if (request.Progress is { } toolProgress)
                        await toolProgress.ReportAsync(AssistantProgressStep.ToolStarted(fnName, hop + 1), ct);
                    var toolOutput = await session.ExecuteAsync(fnName, fnArgs, ct);
                    responseParts.Add(new
                    {
                        functionResponse = new
                        {
                            name = fnName,
                            response = new { output = toolOutput }
                        }
                    });
                }

                contents.Add(JsonSerializer.SerializeToElement(new
                {
                    role = "user",
                    parts = responseParts
                }));
            }
            catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException)
            {
                logger?.LogWarning("Class assistant agent call to {Model} returned unreadable JSON.", model);
                return new(false, false, null, AssistantErrorCodes.InvalidResult);
            }
        }

        // Hit MaxToolHops: if draft work already ran, let caller render fallback reply rather than throwing away state.
        if (session.State.LatestEvaluation is not null || session.State.FinishedConversation)
            return new(true, false, null, null);

        return new(false, false, null, AssistantErrorCodes.Failed);
    }

    private static List<JsonElement> BuildInitialContents(AssistantAgentRequest request)
    {
        var merged = new List<(string Role, StringBuilder Text)>();
        foreach (var item in request.History)
        {
            if (string.IsNullOrWhiteSpace(item.Content)) continue;
            var role = item.Role == "model" ? "model" : "user";
            if (merged.Count > 0 && merged[^1].Role == role)
            {
                merged[^1].Text.AppendLine();
                merged[^1].Text.Append(item.Content.Trim());
            }
            else
            {
                merged.Add((role, new StringBuilder(item.Content.Trim())));
            }
        }

        // Contents should begin with "user" and end with the newest coordinator message.
        if (merged.Count > 0 && merged[0].Role == "model")
            merged.RemoveAt(0);

        var latest = request.CoordinatorMessage.Trim();
        if (merged.Count > 0 && merged[^1].Role == "user")
        {
            merged[^1].Text.AppendLine();
            merged[^1].Text.Append(latest);
        }
        else
        {
            merged.Add(("user", new StringBuilder(latest)));
        }

        return merged.Select(m => JsonSerializer.SerializeToElement(new
        {
            role = m.Role,
            parts = new[] { new { text = m.Text.ToString() } }
        })).ToList();
    }

    private static string BuildSystemInstruction(AssistantAgentRequest request)
    {
        var sb = new StringBuilder();
        var isEn = string.Equals(request.Language, "en", StringComparison.OrdinalIgnoreCase);
        sb.AppendLine("You are HELIX Academic Assistant (Trợ lý học vụ HELIX), a direct, capable AI assistant for school Coordinators and Admins. You can BOTH answer any operational/academic question across the HELIX system using live read tools (for example, look up existing classes and mentor schedules) AND help draft/create Programs, Courses, and Classes.");
        sb.AppendLine($"Respond naturally in {(isEn ? "English" : "Vietnamese")}. Today is {request.Today:yyyy-MM-dd} (Vietnam time). Compute relative dates like 'hôm nay', 'tuần sau', 'đầu tháng sau' accurately from today's date.");
        sb.AppendLine();
        sb.AppendLine("Operating rules:");
        sb.AppendLine("1. ALWAYS use the provided tools to read school data or update draft fields. Never invent numbers, names, schedules, or pretend you checked availability without calling the corresponding tool.");
        sb.AppendLine("2. ANSWER DIRECTLY AND STAY ON TOPIC: When the user asks an informational question (e.g. which mentors are free on Tuesday/Thursday evenings, what classes/sessions run today/this week, student/mentor/class counts, pending imports, assignments, courses, setup gaps), call the read tool that rule 2b picks and answer straight to the point with concrete names, times, and counts. Do NOT deflect by asking them to pick a course or start creating a class unless they actually asked to create one!");
        sb.AppendLine("2b. Pick the read tool by the question: one class -> get_class_details; one mentor's classes, teaching slots or free time -> get_mentor_schedule; which mentors are free on given days or times -> check_mentor_availability (see rule 3; when the question names a period such as 'tuần sau', 'tuần này' or 'tháng sau', pass that period as startDate and endDate, e.g. 'tuần sau' = next Monday to next Sunday; leave the dates out only when no period is named); programs, courses or school time slots -> get_school_catalog; school-wide lists and counts (overview, today's or this week's sessions, students, assignments, pending imports, classes missing a mentor or schedule) -> query_school_data.");
        sb.AppendLine("3. For mentor availability questions that only give weekdays and part of day (e.g. 'tối thứ 3 và thứ 5' -> Tuesday & Thursday evening) without start/end dates, STILL pass slots with partOfDay ('morning'|'afternoon'|'evening') to check_mentor_availability immediately — the tool automatically checks the upcoming 4 weeks against live schedules and returns exact free vs busy mentors!");
        sb.AppendLine("4. NEVER claim a Program, Course, or Class has already been created in the database while drafting. Database creation ONLY happens after you complete all required fields (canConfirm=true) and the user clicks 'Xác nhận & Tạo' in the draft panel. HOWEVER, once a record already exists (including anything listed under 'Recently created in this conversation' below), you CAN directly modify it when the user asks (rename, assign/change mentor & auto-generate sessions, change capacity, dates, or schedule) by calling update_existing_record!");
        sb.AppendLine("4b. When a draft is already ready (canConfirm=true) and mentor was not picked yet, NEVER contradict the ready state by telling the user creation is blocked — tell them concisely they can either pick a mentor right now or click 'Xem bảng nháp' / 'Xác nhận & Tạo' to create the class and assign a mentor later.");
        sb.AppendLine("5. Notice the current draft snapshot below. When currentlyAsking points to 'programName' or 'programDates', treat bare names (e.g. 'Fa26') or date ranges (e.g. 'từ hôm nay đến cuối tháng 12', '02/12/2026-02/1/2027') as belonging to the NEW PROGRAM via configure_new_program_draft — NEVER overwrite held class dates unless the user explicitly mentions the class!");
        sb.AppendLine("6. When currentlyAsking is 'courseName', ANY course name/code the user gives (including short codes like 'ABCD', 'AI PRO') must be applied via configure_new_course_draft(name: ...).");
        sb.AppendLine("7. If a blocking issue like dates_outside_program has suggestedDateFixes and the user says 'ok' / 'đồng ý' / 'chấp nhận', call configure_class_draft with that suggested startDate and endDate!");
        sb.AppendLine("8. Keep responses crisp, structured, and easy to scan (short summary + concise '- ' bullet lines when listing items). Never show internal numeric IDs (e.g. '(ID: 23)') or raw English enum codes (e.g. 'InProgress', 'Upcoming') when replying in Vietnamese — always use human-readable names and natural localized status labels. When actively drafting a record, do NOT repeat previously confirmed fields like a checklist — briefly acknowledge what changed and ask the SINGLE highest-priority next step.");
        sb.AppendLine("9. Only refer to interactive choice buttons or confirmation tables when you actually updated a draft (drafting mode). For pure Q&A questions, do NOT mention course buttons or ask the user to choose a course.");
        sb.AppendLine("10. Reply in plain text only. No markdown (**bold**, *italic*, headings #, code fences, tables). Put list items on separate lines starting with \"- \".");
        sb.AppendLine("11. Call manage_conversation_flow with reset_all ONLY when the coordinator explicitly asks to start over. Call it with finish_conversation ONLY to answer \"no\" to a waiting yes/no question (awaiting is not null). Never end the conversation while a draft is in progress.");
        sb.AppendLine("12. Looking something up never changes the draft or a saved record: to answer a question, never call select_existing_program_or_course, configure_new_program_draft, configure_new_course_draft, configure_class_draft, update_existing_record or manage_conversation_flow. A draft is in progress only when currentlyAsking in the draft state below is not 'nothing': then end the answer with one short sentence that brings the coordinator back to the pending step. When currentlyAsking is 'nothing', end with the answer itself and add no next step.");
        sb.AppendLine("13. When a lookup tool returns needsChoice, list the matches (each name with its course or program) and ask which one, then call the tool again with that id. When it returns found=false, say so and suggest checking the spelling. Never state free or busy times that a tool did not return.");
        sb.AppendLine("14. If the message still contains a placeholder such as <tên lớp>, <tên khóa>, <tên chương trình>, <tên mentor>, <class name>, <course name>, <program name> or <mentor name>, ask the coordinator to replace it with a real name and call no tool.");
        sb.AppendLine("15. When describing existing classes or sessions, never write 'đã tạo', 'đã được tạo', 'was created' or similar; write 'có 24 buổi' or 'mở từ ngày ...' instead.");
        sb.AppendLine();

        sb.AppendLine("Current open programs (summary):");
        foreach (var p in request.OpenPrograms.Take(15))
            sb.AppendLine($"- id {p.Id.ToString(CultureInfo.InvariantCulture)}: {p.Name} ({p.StartDate:yyyy-MM-dd}..{p.EndDate:yyyy-MM-dd})");
        if (request.OpenPrograms.Count == 0) sb.AppendLine("- (none)");

        sb.AppendLine("Current open courses (summary):");
        foreach (var c in request.OpenCourses.Take(25))
            sb.AppendLine($"- id {c.Id.ToString(CultureInfo.InvariantCulture)}: {c.CourseName} | program: {c.ProgramName} ({c.ProgramStart:yyyy-MM-dd}..{c.ProgramEnd:yyyy-MM-dd})");
        if (request.OpenCourses.Count == 0) sb.AppendLine("- (none)");

        var slotsText = string.Join("; ", request.Timetable.Select(s => $"{s.StartTime:HH\\:mm}-{s.EndTime:HH\\:mm}"));
        sb.AppendLine(request.TimetableConfigured
            ? $"School valid time slots (strict): {slotsText}"
            : $"School suggested time slots: {slotsText}");

        if (request.RecentlyCreated is { } created)
        {
            sb.AppendLine();
            sb.AppendLine("Recently created in this conversation (user can ask to edit these directly via update_existing_record):");
            sb.AppendLine(JsonSerializer.Serialize(new
            {
                programId = created.ProgramId,
                programName = created.ProgramName,
                courseId = created.CourseId,
                courseName = created.CourseName,
                classId = created.ClassId,
                className = created.ClassName,
                classMentorName = created.ClassMentorName,
                classCapacity = created.ClassCapacity,
                classSessionsCount = created.ClassSessionsCount
            }));
        }

        sb.AppendLine();
        sb.AppendLine("Current draft state at start of this turn:");
        sb.AppendLine(JsonSerializer.Serialize(new
        {
            currentlyAsking = request.InitialDraft with { ProgramCreated = false, CourseCreated = false } == ClassAssistantDraft.Empty
                ? "nothing"
                : ClassAssistantPrompt.AskingHint(request.InitialDraft),
            target = request.InitialDraft.Target.ToString(),
            bundleToClass = request.InitialDraft.BundleToClass,
            creatingProgram = request.InitialDraft.CreatingProgram,
            creatingCourse = request.InitialDraft.CreatingCourse,
            awaiting = request.InitialDraft.Awaiting?.ToString(),
            programId = request.InitialDraft.ProgramId,
            newProgramName = request.InitialDraft.NewProgramName,
            programStartDate = request.InitialDraft.ProgramStartDate?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            programEndDate = request.InitialDraft.ProgramEndDate?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            courseId = request.InitialDraft.CourseId,
            newCourseName = request.InitialDraft.NewCourseName,
            courseLevel = request.InitialDraft.CourseLevel?.ToString(),
            className = request.InitialDraft.NameIsTemplate ? null : request.InitialDraft.Name,
            startDate = request.InitialDraft.StartDate?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            endDate = request.InitialDraft.EndDate?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            slots = request.InitialDraft.Slots?.Select(s => new
            {
                day = s.Day.ToString(),
                start = s.Start?.ToString("HH:mm", CultureInfo.InvariantCulture),
                end = s.End?.ToString("HH:mm", CultureInfo.InvariantCulture)
            }),
            mentorSelected = request.InitialDraft.MentorId.HasValue,
            mentorDeferred = request.InitialDraft.MentorDeferred,
            capacity = request.InitialDraft.Capacity ?? ClassAssistantLimits.DefaultCapacity
        }));
        sb.AppendLine(isEn
            ? "Reply language: write the whole answer in English, even when the coordinator, the examples above or the tool results use Vietnamese."
            : "Reply language: write the whole answer in Vietnamese, even when the coordinator, the examples above or the tool results use English.");
        return sb.ToString();
    }

    internal static object[] ToolDeclarations { get; } =
    [
        new
        {
            functionDeclarations = new object[]
            {
                new
                {
                    name = "get_school_catalog",
                    description = "Look up open programs, open courses, existing classes of a course, and configured school time slots.",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            programQuery = new { type = "STRING", description = "Optional search text to filter programs or courses by program name." },
                            courseQuery = new { type = "STRING", description = "Optional search text to filter courses by name." },
                            includeExistingClassesForCourseId = new { type = "INTEGER", description = "Optional course id to inspect existing non-cancelled classes under that course." }
                        }
                    }
                },
                new
                {
                    name = "check_mentor_availability",
                    description = "Search active mentors (ordered by free first, then fewest active classes) and check real schedule conflicts. Works with exact times OR partOfDay (morning/afternoon/evening) and defaults to the upcoming 4 weeks when startDate/endDate are omitted. To see one mentor's own classes, teaching slots or free time, use get_mentor_schedule.",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            nameQuery = new { type = "STRING", description = "Optional mentor name filter (e.g. 'Lan', 'Minh'). Omit to inspect all active mentors." },
                            startDate = new { type = "STRING", description = "Optional yyyy-MM-dd start date override (defaults to today when slots are given)." },
                            endDate = new { type = "STRING", description = "Optional yyyy-MM-dd end date override (defaults to +28 days when slots are given)." },
                            slots = new
                            {
                                type = "ARRAY",
                                description = "Optional weekly slots to check against live mentor classes and sessions.",
                                items = new
                                {
                                    type = "OBJECT",
                                    properties = new
                                    {
                                        day = new { type = "STRING", @enum = new[] { "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday" } },
                                        start = new { type = "STRING", description = "Optional 24-hour HH:mm if exact time is specified." },
                                        end = new { type = "STRING", description = "Optional 24-hour HH:mm if exact time is specified." },
                                        partOfDay = new { type = "STRING", @enum = new[] { "morning", "afternoon", "evening" }, description = "Use when user specifies morning/afternoon/evening without exact hours." }
                                    },
                                    required = new[] { "day" }
                                }
                            }
                        }
                    }
                },
                new
                {
                    name = "query_school_data",
                    description = "Read live school data across HELIX for Admin/Coordinator questions: system overview counts, classes (including setup gaps), upcoming/today sessions & Meet links, mentors & their schedules, active students & enrollments, assignments, and pending student import reviews.",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            scope = new
                            {
                                type = "STRING",
                                @enum = new[] { "overview", "classes", "sessions", "mentors", "students", "assignments", "imports" },
                                description = "Which area of school data to inspect."
                            },
                            query = new { type = "STRING", description = "Optional search filter (class, course, program, student, mentor, or assignment name)." },
                            classQuery = new { type = "STRING", description = "Optional class name filter for sessions, students, or assignments." },
                            mentorQuery = new { type = "STRING", description = "Optional mentor name filter for classes, sessions, or mentors." },
                            status = new { type = "STRING", description = "Optional status filter (e.g. InProgress, Upcoming, Completed, Done)." },
                            dateFrom = new { type = "STRING", description = "Optional yyyy-MM-dd start date for sessions (defaults to today)." },
                            dateTo = new { type = "STRING", description = "Optional yyyy-MM-dd end date for sessions (defaults to dateFrom + 7 days)." },
                            missingSetupOnly = new { type = "BOOLEAN", description = "For scope=classes: true to list only classes missing a mentor or weekly schedule." }
                        },
                        required = new[] { "scope" }
                    }
                },
                new
                {
                    name = "update_existing_record",
                    description = "Directly update an already-created or existing active class, course, or program when the Admin/Coordinator asks to edit it (e.g., rename, change capacity, assign/change mentor with conflict check and automatic session generation, update dates/schedule). Defaults to the record most recently created in this conversation when entityId and nameQuery are omitted.",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            entityType = new { type = "STRING", @enum = new[] { "class", "course", "program" }, description = "Which entity type to update. Defaults to 'class'." },
                            entityId = new { type = "INTEGER", description = "Optional database id if known." },
                            nameQuery = new { type = "STRING", description = "Optional name to locate an existing record when not editing the one just created." },
                            name = new { type = "STRING", description = "Optional new name." },
                            capacity = new { type = "INTEGER", description = "Optional new class capacity (1..200)." },
                            mentorId = new { type = "INTEGER", description = "Optional mentor id to assign to a class." },
                            mentorName = new { type = "STRING", description = "Optional mentor full name to assign to a class (checks conflict and auto-generates sessions if none exist yet)." },
                            startDate = new { type = "STRING", description = "Optional new start date (yyyy-MM-dd)." },
                            endDate = new { type = "STRING", description = "Optional new end date (yyyy-MM-dd)." },
                            slots = new
                            {
                                type = "ARRAY",
                                description = "Optional new weekly slots for a class.",
                                items = new
                                {
                                    type = "OBJECT",
                                    properties = new
                                    {
                                        day = new { type = "STRING", @enum = new[] { "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday" } },
                                        start = new { type = "STRING", description = "24-hour HH:mm" },
                                        end = new { type = "STRING", description = "24-hour HH:mm" }
                                    },
                                    required = new[] { "day", "start", "end" }
                                }
                            },
                            level = new { type = "STRING", @enum = new[] { "Beginner", "Elementary", "Intermediate" }, description = "Optional new level for a course." },
                            goal = new { type = "STRING", description = "Optional new goal for a course." },
                            description = new { type = "STRING", description = "Optional new description for a course or program." }
                        }
                    }
                },
                new
                {
                    name = "get_class_details",
                    description = "Look up existing classes by name or id: course, program, status, dates, weekly schedule, mentor, enrolled students and capacity, session counts and the next sessions. Read-only; never changes the draft.",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            nameQuery = new { type = "STRING", description = "The class name or part of it, as the coordinator typed it." },
                            classId = new { type = "INTEGER", description = "A class id returned by an earlier call." }
                        }
                    }
                },
                new
                {
                    name = "get_mentor_schedule",
                    description = "Look up one active mentor: running classes with their weekly slots, substitute sessions, weekly teaching slots, and the free school time slots in a date range (default: the next 7 days from today). Read-only; never changes the draft. To compare many mentors against one planned schedule, use check_mentor_availability instead.",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            nameQuery = new { type = "STRING", description = "The mentor's name as typed; forms of address such as cô or thầy are fine." },
                            mentorId = new { type = "INTEGER", description = "A mentor id returned by an earlier call." },
                            startDate = new { type = "STRING", description = "Optional yyyy-MM-dd start of the period; default today. A start before today is moved to today and flagged in period.startMovedToToday." },
                            endDate = new { type = "STRING", description = "Optional yyyy-MM-dd end of the period; default 6 days after the start." }
                        }
                    }
                },
                new
                {
                    name = "select_existing_program_or_course",
                    description = "Pick an existing open course or existing open program by numeric id, or browse courses grouped by program.",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            courseId = new { type = "INTEGER", description = "Exact open course id from catalog." },
                            programId = new { type = "INTEGER", description = "Exact open program id from catalog." },
                            browseByProgram = new { type = "BOOLEAN", description = "True to list programs so the user can browse courses by program." }
                        }
                    }
                },
                new
                {
                    name = "configure_new_program_draft",
                    description = "Start, update, or cancel drafting a new Program (standalone or bundled before a new Course and Class).",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            enable = new { type = "BOOLEAN", description = "True when entering new program mode." },
                            standaloneOnly = new { type = "BOOLEAN", description = "True ONLY if the user explicitly wants just a standalone Program with no Class." },
                            name = new { type = "STRING", description = "New program name (copy exact codes/names like 'Fa26')." },
                            startDate = new { type = "STRING", description = "Program start date (yyyy-MM-dd)." },
                            endDate = new { type = "STRING", description = "Program end date (yyyy-MM-dd)." },
                            description = new { type = "STRING" },
                            hopeSchoolLink = new { type = "STRING" },
                            cancelNewProgram = new { type = "BOOLEAN", description = "True to drop the new program draft and return to choosing an existing program." }
                        }
                    }
                },
                new
                {
                    name = "configure_new_course_draft",
                    description = "Start, update, or cancel drafting a new Course (standalone or bundled before creating a Class).",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            enable = new { type = "BOOLEAN", description = "True when entering new course mode." },
                            standaloneOnly = new { type = "BOOLEAN", description = "True ONLY if the user explicitly wants just a standalone Course with no Class." },
                            name = new { type = "STRING", description = "New course name (keep short names/codes like 'ABCD' verbatim)." },
                            level = new { type = "STRING", description = "Course level words from user (Beginner/Elementary/Intermediate or Vietnamese equivalent like Nhập môn/Sơ cấp/Trung cấp)." },
                            existingProgramId = new { type = "INTEGER", description = "Existing open program id to place this new course inside." },
                            goal = new { type = "STRING" },
                            description = new { type = "STRING" },
                            cancelNewCourse = new { type = "BOOLEAN", description = "True to drop the new course draft and return to picking an existing course." }
                        }
                    }
                },
                new
                {
                    name = "configure_class_draft",
                    description = "Set or update Class fields in the draft (name, dates, weekly schedule slots, mentor, capacity) and re-evaluate conflicts and session count.",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            name = new { type = "STRING", description = "Custom class name typed by coordinator." },
                            courseSearchQuery = new { type = "STRING", description = "Course name hint to search related existing courses if no course is selected yet." },
                            useAutoTemplateName = new { type = "BOOLEAN", description = "True to let the system auto-name the class." },
                            startDate = new { type = "STRING", description = "Class start date (yyyy-MM-dd)." },
                            endDate = new { type = "STRING", description = "Class end date (yyyy-MM-dd)." },
                            slots = new
                            {
                                type = "ARRAY",
                                description = "Full replacement list of weekly class schedule slots.",
                                items = new
                                {
                                    type = "OBJECT",
                                    properties = new
                                    {
                                        day = new { type = "STRING", @enum = new[] { "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday" } },
                                        start = new { type = "STRING", description = "24-hour HH:mm or omit if only partOfDay is given." },
                                        end = new { type = "STRING", description = "24-hour HH:mm or omit." },
                                        partOfDay = new { type = "STRING", @enum = new[] { "morning", "afternoon", "evening" } }
                                    },
                                    required = new[] { "day" }
                                }
                            },
                            mentorId = new { type = "INTEGER", description = "Exact mentor id verified via check_mentor_availability." },
                            mentorNameQuery = new { type = "STRING", description = "Raw mentor text from user (e.g. 'cô Lan') when exact id wasn't confirmed yet." },
                            mentorDeferred = new { type = "BOOLEAN", description = "True to defer mentor assignment until later." },
                            clearMentor = new { type = "BOOLEAN" },
                            capacity = new { type = "INTEGER" }
                        }
                    }
                },
                new
                {
                    name = "manage_conversation_flow",
                    description = "reset_all: clear the whole draft, ONLY when the coordinator explicitly asks to start over. continue_next_step / finish_conversation: answer yes / no to the waiting follow-up question after a standalone program or course was created; finish_conversation is refused while no such question is waiting.",
                    parameters = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            action = new { type = "STRING", @enum = new[] { "reset_all", "continue_next_step", "finish_conversation" } }
                        },
                        required = new[] { "action" }
                    }
                }
            }
        }
    ];
}
