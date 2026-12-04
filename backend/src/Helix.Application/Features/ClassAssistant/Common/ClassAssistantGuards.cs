using Helix.Application.Common.Exceptions;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Domain.Enums;

namespace Helix.Application.Features.ClassAssistant.Common;

/// <summary>Checks shared by the three confirm commands.</summary>
internal static class ClassAssistantGuards
{
    public const string InvalidCode = "ASSISTANT_DRAFT_INVALID";

    public static void RequireOpen(AssistantConversationStatus status, DateTimeOffset version, DateTimeOffset expected)
    {
        if (status == AssistantConversationStatus.Completed)
            throw new ConflictException("This conversation has ended.", "ASSISTANT_CONVERSATION_COMPLETED");
        if (version != expected)
            throw new ConflictException("The conversation changed elsewhere. Reload and try again.", "ASSISTANT_CONVERSATION_CHANGED");
    }

    /// <summary>The button was pressed in a tab that shows an older step: the draft is on another step or waits for yes or no.</summary>
    public static void RequireStep(ClassAssistantDraft draft, DraftTarget expected, string language)
    {
        if (draft.Target != expected || draft.Awaiting is not null)
            throw new ConflictException(ClassAssistantReplyComposer.WrongStep(language), InvalidCode);
    }

    /// <summary>The first blocking problem in words, or the list of what is missing. Written in the request's language.</summary>
    public static string InvalidDraftText(DraftEvaluation evaluation, string language)
    {
        var blocking = evaluation.Issues.FirstOrDefault(issue => issue.Blocking);
        return blocking is not null
            ? ClassAssistantReplyComposer.IssueText(blocking, language)
            : ClassAssistantReplyComposer.MissingText(evaluation.Missing, language);
    }

    public static ConflictException Changed(Exception inner) =>
        new("The conversation changed elsewhere. Reload and try again.", inner, "ASSISTANT_CONVERSATION_CHANGED");
}
