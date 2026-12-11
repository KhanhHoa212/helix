using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Agent;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Prompts;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.ClassAssistant.Commands.SendMessage;

/// <summary>
/// One chat turn: two short database transactions around the model call. No connection or transaction is held
/// while waiting for the model. When the Gemini agent is configured it converses and calls tools that edit the draft in
/// memory; its reply is cleaned to plain text and replaced by the template reply when it is empty or wrongly claims that
/// something was created (only the confirm commands create records). When the agent fails before it changed anything
/// and failed quickly, the classic interpreter path runs instead: Gemini only reads the message into draft fields and
/// the reply is written from templates.
/// </summary>
public sealed class SendClassAssistantMessageCommandHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser,
    IClassAssistantInterpreter interpreter,
    IDateTimeService clock,
    IClassAssistantReplyWriter? replyWriter = null,
    IClassAssistantAgent? agent = null,
    ILogger<SendClassAssistantMessageCommandHandler>? logger = null,
    IAssistantTurnProgress? progress = null,
    IAiOperationTracker? usageTracker = null) : IRequestHandler<SendClassAssistantMessageCommand, ClassAssistantTurnDto>
{
    private const string ChangedMessage = "The conversation changed elsewhere. Reload and try again.";
    private const string CompletedMessage = "This conversation has ended.";
    private const string AgentPromptVersion = ClassAssistantPrompt.AgentVersion;
    private const int InterpreterFallbackMaxAgentLatencyMs = 10_000;

    public async Task<ClassAssistantTurnDto> Handle(SendClassAssistantMessageCommand request, CancellationToken cancellationToken)
    {
        var actor = await ClassAssistantAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var language = request.Language;
        var useAgent = agent is { IsConfigured: true };
        // Before any write: a server without a key must not leave half a conversation behind.
        if (!useAgent && !interpreter.IsConfigured)
            throw new ServiceUnavailableException(ClassAssistantReplyComposer.NotConfigured(language), AssistantErrorCodes.NotConfigured);

        var now = new DateTimeOffset(clock.UtcNow);

        AssistantConversation conversation;
        AssistantMessage userMessage;
        var retry = await FindExistingMessageAsync(request, actor.Id, cancellationToken);
        if (retry is not null)
        {
            conversation = retry.Conversation;
            if (request.ConversationId.HasValue && request.ConversationId.Value != conversation.Id)
                throw new NotFoundException(nameof(AssistantConversation), request.ConversationId.Value);
            var hasCreatedOnRetry = HasCreatedRecord(conversation);
            if (conversation.Status == AssistantConversationStatus.Completed && !hasCreatedOnRetry)
                throw new ConflictException(CompletedMessage, "ASSISTANT_CONVERSATION_COMPLETED");
            if (conversation.Status == AssistantConversationStatus.Completed && hasCreatedOnRetry)
            {
                conversation.Status = AssistantConversationStatus.Drafting;
                conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(ClassAssistantDraft.Empty);
            }

            var answered = await AnswerForRetryAsync(conversation, retry, cancellationToken);
            if (answered is not null)
                return new ClassAssistantTurnDto(conversation.Id, conversation.UpdatedAt,
                    ClassAssistantConversations.ToDto(retry), ClassAssistantConversations.ToDto(answered), conversation.Status);
            userMessage = retry;
        }
        else
        {
            var text = request.Text.Trim();
            if (request.ConversationId.HasValue)
            {
                conversation = await ClassAssistantConversations.GetOwnedAsync(context, request.ConversationId.Value, actor.Id, cancellationToken);
            }
            else
            {
                conversation = new AssistantConversation
                {
                    UserId = actor.Id,
                    Title = text.Length <= ClassAssistantLimits.TitleLength ? text : text[..ClassAssistantLimits.TitleLength],
                    Status = AssistantConversationStatus.Drafting,
                    LastMessageAt = now
                };
                context.AssistantConversations.Add(conversation);
            }

            var hasCreated = HasCreatedRecord(conversation);
            if (conversation.Status == AssistantConversationStatus.Completed)
            {
                if (hasCreated)
                {
                    conversation.Status = AssistantConversationStatus.Drafting;
                    conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(ClassAssistantDraft.Empty);
                }
                else
                {
                    throw new ConflictException(CompletedMessage, "ASSISTANT_CONVERSATION_COMPLETED");
                }
            }
            if (conversation.UserMessageCount >= ClassAssistantLimits.MaxUserMessages)
                throw new ConflictException(
                    $"This conversation reached {ClassAssistantLimits.MaxUserMessages} messages.", "ASSISTANT_CONVERSATION_FULL");

            userMessage = new AssistantMessage
            {
                Conversation = conversation,
                ClientMessageId = request.ClientMessageId,
                Role = AssistantMessageRole.User,
                Kind = AssistantMessageKind.Text,
                Content = text,
                CreatedAt = now
            };
            context.AssistantMessages.Add(userMessage);
            conversation.UserMessageCount++;
            conversation.LastMessageAt = now;
            await SaveAsync(cancellationToken); // short transaction 1
        }

        // No transaction is open from here until the second save.
        // Read once for the whole turn and shared by the tools and every evaluation below. A snapshot from the start of the
        // turn is enough: the confirm commands evaluate again against fresh data before they write anything.
        var catalog = await AssistantCatalog.LoadAsync(context, cancellationToken);
        var courses = catalog.OpenCourses;
        var programs = catalog.OpenPrograms;
        var timetable = catalog.Timetable;
        var current = ClassAssistantConversations.ReadDraft(conversation);
        var today = AcademicDeliveryPolicy.LocalTime(clock.UtcNow).Date;

        AssistantMessage reply;
        DateTimeOffset repliedAt;
        AssistantTurnMetric metric;
        // One AI operation per answered turn: the agent, the interpreter fallback and the reply writer join it.
        using var operation = usageTracker?.Begin(AiFeature.AcademicAssistant, cancellationToken);
        if (useAgent)
        {
            var hasCreatedInConversation = HasCreatedRecord(conversation);
            var recentlyCreated = hasCreatedInConversation
                ? await LoadRecentlyCreatedAsync(conversation, cancellationToken)
                : null;
            var agentHistory = await RecentAgentMessagesAsync(conversation.Id, userMessage, language, cancellationToken);
            var toolSession = new AssistantToolSession(context, clock, current, language, catalog, recentlyCreated);
            var agentResult = await agent!.RunTurnAsync(new AssistantAgentRequest(
                userMessage.Content, today, language, current, agentHistory, courses, programs, timetable.Slots, timetable.IsConfigured, progress, recentlyCreated),
                toolSession, cancellationToken);

            if (!agentResult.Succeeded && !agentResult.DraftChanged && agentResult.LatencyMs <= InterpreterFallbackMaxAgentLatencyMs
                && interpreter.IsConfigured)
            {
                // The agent failed before any tool changed the draft and was quick to fail: the classic path can still answer.
                conversation.InputTokensTotal += agentResult.InputTokens ?? 0;
                conversation.OutputTokensTotal += agentResult.OutputTokens ?? 0;
                (reply, repliedAt, metric) = await RunInterpreterAsync(
                    conversation, userMessage, current, language, today, catalog,
                    AssistantTurnPath.InterpreterFallback, agentResult.InputTokens, agentResult.OutputTokens, cancellationToken);
            }
            else
            {
                repliedAt = new DateTimeOffset(clock.UtcNow);
                reply = new AssistantMessage
                {
                    Conversation = conversation,
                    Role = AssistantMessageRole.Assistant,
                    PromptVersion = AgentPromptVersion,
                    Model = agentResult.Model,
                    InputTokens = agentResult.InputTokens,
                    OutputTokens = agentResult.OutputTokens,
                    LatencyMs = agentResult.LatencyMs,
                    CreatedAt = repliedAt
                };
                metric = new AssistantTurnMetric
                {
                    Conversation = conversation,
                    OccurredAt = repliedAt,
                    Path = AssistantTurnPath.Agent,
                    Model = agentResult.Model,
                    PromptVersion = AgentPromptVersion,
                    Succeeded = agentResult.Succeeded,
                    ErrorCode = agentResult.Succeeded ? null : agentResult.ErrorCode ?? AssistantErrorCodes.Failed,
                    InputTokens = agentResult.InputTokens,
                    OutputTokens = agentResult.OutputTokens,
                    LatencyMs = agentResult.LatencyMs,
                    ToolHops = (short?)agentResult.ToolHops,
                    UsedFallbackModel = agentResult.UsedFallbackModel
                };
                conversation.InputTokensTotal += agentResult.InputTokens ?? 0;
                conversation.OutputTokensTotal += agentResult.OutputTokens ?? 0;

                if (!agentResult.Succeeded)
                {
                    reply.Kind = AssistantMessageKind.Error;
                    reply.ErrorCode = agentResult.ErrorCode ?? AssistantErrorCodes.Failed;
                    reply.Content = ClassAssistantReplyComposer.AiUnavailable(language, reply.ErrorCode);
                    conversation.AiErrorCount++;
                }
                else if (agentResult.FinishedConversation)
                {
                    conversation.LatencyMsTotal += agentResult.LatencyMs;
                    conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(agentResult.FinalDraft with { Awaiting = null });
                    conversation.Status = AssistantConversationStatus.Completed;
                    reply.Kind = AssistantMessageKind.Text;
                    reply.Content = CleanAgentReply(agentResult.ReplyText, agentResult.FinalDraft, hasCreatedInConversation)
                        ?? ClassAssistantReplyComposer.Finished(language);
                }
                else if (agentResult.FinalEvaluation is null
                    && agentResult.FinalDraft with { ProgramCreated = false, CourseCreated = false } == ClassAssistantDraft.Empty
                    && agentResult.ToolsUsed is { } toolsUsed && toolsUsed.Any(AssistantToolNames.IsLookup))
                {
                    // A turn on a draft that was never started in which the agent ran a lookup tool: the answer is plain text,
                    // so no draft payload is saved and the stored draft stays as it was. A turn without a lookup tool (for
                    // example a create request answered with blank text) takes the draft fallback below.
                    conversation.LatencyMsTotal += agentResult.LatencyMs;
                    reply.Kind = AssistantMessageKind.Text;
                    reply.Content = CleanAgentReply(agentResult.ReplyText, agentResult.FinalDraft, hasCreatedInConversation)
                        ?? ClassAssistantReplyComposer.LookupUnanswered(language);
                }
                else
                {
                    conversation.LatencyMsTotal += agentResult.LatencyMs;
                    var cleanedReply = CleanAgentReply(agentResult.ReplyText, agentResult.FinalDraft, hasCreatedInConversation);
                    var pureInquiry = !agentResult.DraftChanged
                        && agentResult.FinalEvaluation is null
                        && !HasActiveDraft(agentResult.FinalDraft);

                    if (pureInquiry && !string.IsNullOrWhiteSpace(cleanedReply))
                    {
                        reply.Kind = AssistantMessageKind.Text;
                        reply.Content = cleanedReply;
                        reply.PayloadJson = null;
                        conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(agentResult.FinalDraft);
                    }
                    else
                    {
                        var evaluation = agentResult.FinalEvaluation
                            ?? await AssistantDraftEvaluation.EvaluateAsync(context, clock, agentResult.FinalDraft, language, cancellationToken, catalog);
                        if (evaluation.AskMentor && evaluation.Target == DraftTarget.Class)
                            evaluation = evaluation with { Draft = evaluation.Draft with { MentorAsked = true } };

                        var payload = evaluation.Draft.Awaiting is not null
                            ? ClassAssistantReplyComposer.AwaitingPayload(evaluation, language)
                            : ClassAssistantReplyComposer.ToPayload(evaluation, language);
                        var fallback = evaluation.Draft.Awaiting is { } waitingStep
                            ? ClassAssistantReplyComposer.AwaitingReminder(waitingStep, language)
                            : ClassAssistantReplyComposer.Compose(evaluation, AssistantIntent.ProvideInfo, language, current).Text;

                        reply.Kind = AssistantMessageKind.Text;
                        reply.Content = cleanedReply ?? fallback;
                        reply.PayloadJson = JsonSerializer.Serialize(payload, ClassAssistantJson.Options);
                        conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(evaluation.Draft);
                    }
                }
            }
        }
        else
        {
            (reply, repliedAt, metric) = await RunInterpreterAsync(
                conversation, userMessage, current, language, today, catalog,
                AssistantTurnPath.Interpreter, null, null, cancellationToken);
        }

        // Closed before the save, so a database failure is not counted as an AI failure.
        if (metric.Succeeded) operation?.Succeeded();
        else operation?.Failed(metric.ErrorCode);
        operation?.Dispose();

        await ReportAsync(AssistantProgressStep.Saving, cancellationToken);
        context.AssistantMessages.Add(reply);
        // One content-free row per answered turn, in the same transaction as the reply. A retry that returned its existing
        // answer and a client that left (nothing is saved) never reach this line, so they leave no row.
        context.AssistantTurnMetrics.Add(metric);
        conversation.AssistantMessageCount++;
        conversation.LastMessageAt = repliedAt;
        await SaveAsync(cancellationToken); // short transaction 2

        return new ClassAssistantTurnDto(conversation.Id, conversation.UpdatedAt,
            ClassAssistantConversations.ToDto(userMessage), ClassAssistantConversations.ToDto(reply), conversation.Status);
    }

    /// <summary>
    /// The classic path: Gemini reads the message into draft fields and the reply is written from templates.
    /// Used when no agent is configured, and when the agent failed before it changed anything.
    /// </summary>
    private async Task<(AssistantMessage Reply, DateTimeOffset RepliedAt, AssistantTurnMetric Metric)> RunInterpreterAsync(
        AssistantConversation conversation,
        AssistantMessage userMessage,
        ClassAssistantDraft current,
        string language,
        DateOnly today,
        AssistantCatalog catalog,
        AssistantTurnPath path,
        int? agentInputTokens,
        int? agentOutputTokens,
        CancellationToken cancellationToken)
    {
        var usage = new ReplyWriterUsage();
        var courses = catalog.OpenCourses;
        var programs = catalog.OpenPrograms;
        var timetable = catalog.Timetable;
        AssistantMessage reply;
        DateTimeOffset repliedAt;
        var history = await RecentCoordinatorMessagesAsync(conversation.Id, userMessage, cancellationToken);
        await ReportAsync(AssistantProgressStep.Thinking(1), cancellationToken);
        var result = await interpreter.InterpretAsync(new AssistantInterpretationRequest(
            userMessage.Content, today, language, current, history, courses, timetable.Slots, timetable.IsConfigured, programs),
            cancellationToken);

        // The model may have taken many seconds: the reply is stamped after it answered, not when the request began.
        repliedAt = new DateTimeOffset(clock.UtcNow);
        reply = new AssistantMessage
        {
            Conversation = conversation,
            Role = AssistantMessageRole.Assistant,
            PromptVersion = ClassAssistantPrompt.Version,
            Model = result.Model,
            InputTokens = result.InputTokens,
            OutputTokens = result.OutputTokens,
            LatencyMs = result.LatencyMs,
            CreatedAt = repliedAt
        };

        // Tokens are cost even when the answer is unusable; latency only describes answers that worked.
        conversation.InputTokensTotal += result.InputTokens ?? 0;
        conversation.OutputTokensTotal += result.OutputTokens ?? 0;

        if (result.Interpretation is null)
        {
            reply.Kind = AssistantMessageKind.Error;
            reply.ErrorCode = result.ErrorCode ?? AssistantErrorCodes.Failed;
            reply.Content = ClassAssistantReplyComposer.AiUnavailable(language, reply.ErrorCode);
            conversation.AiErrorCount++;
        }
        else
        {
            conversation.LatencyMsTotal += result.LatencyMs;
            var interpretation = result.Interpretation;
            reply.Kind = AssistantMessageKind.Text;
            if (current.Awaiting is { } awaiting && interpretation.Intent == AssistantIntent.Cancel)
            {
                // "No" to "do you want to create the next thing?": the conversation ends, nothing is created.
                conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(current with { Awaiting = null });
                conversation.Status = AssistantConversationStatus.Completed;
                reply.Content = ClassAssistantReplyComposer.Finished(language);
            }
            else if (interpretation.Intent == AssistantIntent.Inquiry)
            {
                var evaluation = await AssistantDraftEvaluation.EvaluateAsync(context, clock, current, language, cancellationToken, catalog);
                var mentors = interpretation.InquiryTopic == AssistantInquiryTopic.Mentors
                    ? await catalog.GetActiveMentorsAsync(cancellationToken)
                    : [];
                var composed = ClassAssistantReplyComposer.ComposeInquiry(
                    evaluation, interpretation, courses, programs, mentors, language, current.Awaiting);
                reply.Content = composed.Text;
                reply.PayloadJson = JsonSerializer.Serialize(composed.Payload, ClassAssistantJson.Options);
            }
            else if (current.Awaiting is { } waiting && (interpretation.Intent == AssistantIntent.OffTopic
                || interpretation.Target is { } requested && requested != waiting
                || interpretation.Intent == AssistantIntent.ProvideInfo && !interpretation.ProvidesDetailsFor(waiting)))
            {
                // Something else was typed while a yes/no question is open: ask it again, change nothing.
                var evaluation = await AssistantDraftEvaluation.EvaluateAsync(context, clock, current, language, cancellationToken, catalog);
                var fallback = ClassAssistantReplyComposer.AwaitingReminder(waiting, language);
                reply.Content = await WriteNaturalReplyAsync(
                    evaluation, current, userMessage.Content, interpretation.Intent, history, language, fallback, conversation, usage, cancellationToken);
                reply.PayloadJson = JsonSerializer.Serialize(ClassAssistantReplyComposer.AwaitingPayload(evaluation, language), ClassAssistantJson.Options);
            }
            else if (interpretation.Target is { } target && interpretation.Intent != AssistantIntent.Cancel
                && (target == DraftTarget.Program && current.ProgramCreated || target == DraftTarget.Course && current.CourseCreated))
            {
                var evaluation = await AssistantDraftEvaluation.EvaluateAsync(context, clock, current, language, cancellationToken, catalog);
                reply.Content = ClassAssistantReplyComposer.AlreadyCreated(target, language);
                reply.PayloadJson = JsonSerializer.Serialize(ClassAssistantReplyComposer.ToPayload(evaluation, language), ClassAssistantJson.Options);
            }
            else if (interpretation.Intent == AssistantIntent.OffTopic)
            {
                var evaluation = await AssistantDraftEvaluation.EvaluateAsync(context, clock, current, language, cancellationToken, catalog);
                var fallback = ClassAssistantReplyComposer.OffTopic(language);
                reply.Content = await WriteNaturalReplyAsync(
                    evaluation, current, userMessage.Content, AssistantIntent.OffTopic, history, language, fallback, conversation, usage, cancellationToken);
                reply.PayloadJson = JsonSerializer.Serialize(ClassAssistantReplyComposer.ToPayload(evaluation, language), ClassAssistantJson.Options);
            }
            else
            {
                // "Yes" (or yes plus details for the next step): move on to the step that was asked about, then read the rest.
                var answeredYes = current.Awaiting is not null;
                var basis = answeredYes ? ClassAssistantSteps.Continue(current) : current;
                var merged = ClassAssistantDraftMerger.Merge(basis, interpretation);
                var evaluation = await AssistantDraftEvaluation.EvaluateAsync(context, clock, merged, language, cancellationToken, catalog);
                // The mentor question is asked once; remember that it was.
                if (evaluation.AskMentor && evaluation.Target == DraftTarget.Class)
                    evaluation = evaluation with { Draft = evaluation.Draft with { MentorAsked = true } };
                if (answeredYes) interpretation = interpretation with { Intent = AssistantIntent.ProvideInfo };
                var composed = ClassAssistantReplyComposer.Compose(evaluation, interpretation.Intent, language, current);
                reply.Content = await WriteNaturalReplyAsync(
                    evaluation, current, userMessage.Content, interpretation.Intent, history, language, composed.Text, conversation, usage, cancellationToken);
                reply.PayloadJson = JsonSerializer.Serialize(composed.Payload, ClassAssistantJson.Options);
                conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(evaluation.Draft);
            }
        }

        // Same accounting as the conversation counters, so the report and the dashboard agree: tokens of every model call of
        // the turn (the failed agent attempt included, then the interpreter, then the reply writer when it ran). The latency
        // is the interpreter call plus the reply writer; the failed agent attempt is left out, as the counters leave it out.
        var metric = new AssistantTurnMetric
        {
            Conversation = conversation,
            OccurredAt = repliedAt,
            Path = path,
            Model = result.Model,
            PromptVersion = ClassAssistantPrompt.Version,
            Succeeded = result.Interpretation is not null,
            ErrorCode = result.Interpretation is null ? reply.ErrorCode : null,
            InputTokens = SumTokens(agentInputTokens, result.InputTokens, usage.InputTokens),
            OutputTokens = SumTokens(agentOutputTokens, result.OutputTokens, usage.OutputTokens),
            LatencyMs = result.LatencyMs + usage.LatencyMs
        };
        return (reply, repliedAt, metric);
    }

    private static int? SumTokens(params int?[] parts) => parts.All(p => p is null) ? null : parts.Sum(p => p ?? 0);

    /// <summary>What the natural-language reply writer used during one interpreter turn.</summary>
    private sealed class ReplyWriterUsage
    {
        public int? InputTokens { get; private set; }
        public int? OutputTokens { get; private set; }
        public int LatencyMs { get; private set; }

        public void Add(int? input, int? output, int latencyMs)
        {
            if (input is { } i) InputTokens = (InputTokens ?? 0) + i;
            if (output is { } o) OutputTokens = (OutputTokens ?? 0) + o;
            LatencyMs += latencyMs;
        }
    }

    /// <summary>
    /// Plain text only, and never a claim that something was created: a chat turn creates nothing, so only a draft that
    /// already records an earlier confirmed creation may mention one. Null means "use the template reply".
    /// </summary>
    private string? CleanAgentReply(string? text, ClassAssistantDraft draft, bool hasCreatedInConversation = false)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        var plain = AssistantReplySanitizer.ToPlainText(text);
        if (plain.Length == 0) return null;
        if (AssistantReplySanitizer.ClaimsCreation(plain) && !draft.ProgramCreated && !draft.CourseCreated && !hasCreatedInConversation)
        {
            logger?.LogWarning("Class assistant agent reply replaced: it claimed a record was created, but nothing was.");
            return null;
        }

        return plain;
    }

    private static bool HasCreatedRecord(AssistantConversation conversation) =>
        conversation.CreatedClassId.HasValue
        || conversation.CreatedCourseId.HasValue
        || conversation.CreatedProgramId.HasValue;

    private async Task<AssistantCreatedContext?> LoadRecentlyCreatedAsync(AssistantConversation conversation, CancellationToken ct)
    {
        string? programName = null;
        string? courseName = null;
        string? className = null;
        string? classMentorName = null;
        int? classCapacity = null;
        int? classSessionsCount = null;

        if (conversation.CreatedProgramId is { } pid && context.Programs is not null)
            programName = await context.Programs.AsNoTracking().Where(p => p.Id == pid).Select(p => p.Name).SingleOrDefaultAsync(ct);

        if (conversation.CreatedCourseId is { } cid && context.Courses is not null)
            courseName = await context.Courses.AsNoTracking().Where(c => c.Id == cid).Select(c => c.Name).SingleOrDefaultAsync(ct);

        if (conversation.CreatedClassId is { } classId && context.Classes is not null)
        {
            var cls = await context.Classes.AsNoTracking()
                .Where(c => c.Id == classId)
                .Select(c => new
                {
                    c.Name,
                    MentorName = c.Mentor != null ? c.Mentor.FullName : null,
                    c.Capacity,
                    SessionsCount = c.Sessions.Count(s => s.Status != SessionStatus.Cancelled)
                })
                .SingleOrDefaultAsync(ct);
            if (cls is not null)
            {
                className = cls.Name;
                classMentorName = cls.MentorName;
                classCapacity = cls.Capacity;
                classSessionsCount = cls.SessionsCount;
            }
        }

        return new AssistantCreatedContext(
            conversation.CreatedProgramId, programName,
            conversation.CreatedCourseId, courseName,
            conversation.CreatedClassId, className, classMentorName, classCapacity, classSessionsCount);
    }

    private async Task<string> WriteNaturalReplyAsync(
        DraftEvaluation evaluation,
        ClassAssistantDraft before,
        string userText,
        AssistantIntent intent,
        IReadOnlyList<AssistantHistoryLine> history,
        string language,
        string fallback,
        AssistantConversation conversation,
        ReplyWriterUsage usage,
        CancellationToken ct)
    {
        if (replyWriter is not { IsConfigured: true })
            return fallback;

        var writerContext = ClassAssistantReplyComposer.BuildReplyContext(
            evaluation, before, userText, intent, history, language, fallback);
        var result = await replyWriter.WriteReplyAsync(writerContext, ct);
        conversation.InputTokensTotal += result.InputTokens ?? 0;
        conversation.OutputTokensTotal += result.OutputTokens ?? 0;
        conversation.LatencyMsTotal += result.LatencyMs;
        usage.Add(result.InputTokens, result.OutputTokens, result.LatencyMs);
        return !string.IsNullOrWhiteSpace(result.Text) ? result.Text! : fallback;
    }

    private Task<AssistantMessage?> FindExistingMessageAsync(
        SendClassAssistantMessageCommand request, long userId, CancellationToken ct) =>
        context.AssistantMessages.Include(m => m.Conversation)
            .FirstOrDefaultAsync(m => m.ClientMessageId == request.ClientMessageId && m.Conversation.UserId == userId, ct);

    /// <summary>
    /// For a retried message: the reply it already has, or null when it must be answered again.
    /// A newer coordinator message makes the retry a conflict, so an old message never overwrites newer information.
    /// </summary>
    private async Task<AssistantMessage?> AnswerForRetryAsync(
        AssistantConversation conversation, AssistantMessage retry, CancellationToken ct)
    {
        var messages = await context.AssistantMessages.Where(m => m.ConversationId == conversation.Id)
            .OrderBy(m => m.Id).ToListAsync(ct);
        var next = messages.FirstOrDefault(m => m.Id > retry.Id
            && m.Role != AssistantMessageRole.Assistant);
        var replies = messages.Where(m => m.Id > retry.Id && m.Role == AssistantMessageRole.Assistant
            && (next is null || m.Id < next.Id)).ToList();

        var answered = replies.FirstOrDefault(m => m.Kind != AssistantMessageKind.Error);
        if (answered is not null) return answered;
        if (next is not null)
            throw new ConflictException(ChangedMessage, "ASSISTANT_CONVERSATION_CHANGED");
        return null;
    }

    private async Task<IReadOnlyList<AssistantHistoryLine>> RecentCoordinatorMessagesAsync(
        long conversationId, AssistantMessage current, CancellationToken ct)
    {
        // Only what the coordinator typed: assistant replies can carry a mentor's name taken from the database.
        var lines = await context.AssistantMessages.AsNoTracking()
            .Where(m => m.ConversationId == conversationId && m.Role == AssistantMessageRole.User
                && m.Kind == AssistantMessageKind.Text && m.Id != current.Id)
            .OrderByDescending(m => m.Id).Take(ClassAssistantLimits.RecentMessagesForAi)
            .Select(m => m.Content).ToListAsync(ct);
        lines.Reverse();
        return lines.Select(text => new AssistantHistoryLine(AssistantMessageRole.User, text)).ToList();
    }

    private async Task<IReadOnlyList<AssistantAgentMessage>> RecentAgentMessagesAsync(
        long conversationId, AssistantMessage current, string language, CancellationToken ct)
    {
        var rows = await context.AssistantMessages.AsNoTracking()
            .Where(m => m.ConversationId == conversationId
                && m.Id != current.Id
                && (m.Role == AssistantMessageRole.User
                    || (m.Role == AssistantMessageRole.Assistant && m.Kind == AssistantMessageKind.Text)
                    || (m.Role == AssistantMessageRole.System
                        && (m.Kind == AssistantMessageKind.ClassCreated
                            || m.Kind == AssistantMessageKind.CourseCreated
                            || m.Kind == AssistantMessageKind.ProgramCreated))))
            .OrderByDescending(m => m.Id)
            .Take(12)
            .Select(m => new { m.Role, m.Kind, m.Content })
            .ToListAsync(ct);
        rows.Reverse();
        return rows.Select(r => new AssistantAgentMessage(
            r.Role == AssistantMessageRole.User ? "user" : "model",
            r.Role == AssistantMessageRole.User && r.Kind == AssistantMessageKind.DraftEdit
                ? (string.Equals(language, "en", StringComparison.OrdinalIgnoreCase) ? $"[Button choice: {r.Content}]" : $"[Thao tác chọn nút: {r.Content}]")
                : r.Content)).ToList();
    }

    private ValueTask ReportAsync(AssistantProgressStep step, CancellationToken ct) =>
        progress is null ? ValueTask.CompletedTask : progress.ReportAsync(step, ct);

    private static bool HasActiveDraft(ClassAssistantDraft d) =>
        d.Target != DraftTarget.Class
        || d.Awaiting is not null
        || d.ProgramCreated
        || d.CourseCreated
        || d.BundleToClass
        || d.CreatingProgram
        || d.CreatingCourse
        || d.BrowsePrograms
        || d.ProgramId is not null
        || !string.IsNullOrWhiteSpace(d.ProgramText)
        || !string.IsNullOrWhiteSpace(d.NewProgramName)
        || d.ProgramStartDate is not null
        || d.ProgramEndDate is not null
        || !string.IsNullOrWhiteSpace(d.ProgramDescription)
        || !string.IsNullOrWhiteSpace(d.HopeSchoolLink)
        || !string.IsNullOrWhiteSpace(d.NewCourseName)
        || d.CourseLevel is not null
        || !string.IsNullOrWhiteSpace(d.CourseLevelText)
        || !string.IsNullOrWhiteSpace(d.CourseGoal)
        || !string.IsNullOrWhiteSpace(d.CourseDescription)
        || d.CourseId is not null
        || !string.IsNullOrWhiteSpace(d.CourseText)
        || !string.IsNullOrWhiteSpace(d.Name)
        || d.NameIsTemplate
        || d.NameDeferred
        || d.StartDate is not null
        || d.EndDate is not null
        || (d.Slots is { Count: > 0 })
        || d.MentorId is not null
        || !string.IsNullOrWhiteSpace(d.MentorText)
        || d.MentorDeferred
        || d.MentorAsked
        || d.Capacity is not null;

    private async Task SaveAsync(CancellationToken ct)
    {
        try
        {
            await context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException(ChangedMessage, exception, "ASSISTANT_CONVERSATION_CHANGED");
        }
    }
}
