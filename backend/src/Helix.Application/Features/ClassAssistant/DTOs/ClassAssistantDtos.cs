using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Enums;

namespace Helix.Application.Features.ClassAssistant.DTOs;

/// <summary>Weekly slot sent when the coordinator edits the schedule by hand: both times are required.</summary>
public sealed record ClassAssistantSlotDto(DayOfWeek Day, TimeOnly Start, TimeOnly End);

/// <summary>Weekly slot shown in the draft card: times may be empty ("Mon, Wed · no time yet").</summary>
public sealed record ClassAssistantDraftSlotDto(DayOfWeek Day, TimeOnly? Start, TimeOnly? End);

public sealed record ClassAssistantDraftDto(
    long? CourseId,
    string? CourseName,
    string? ProgramName,
    string? Name,
    bool NameIsTemplate,
    DateOnly? StartDate,
    DateOnly? EndDate,
    IReadOnlyList<ClassAssistantDraftSlotDto> Slots,
    long? MentorId,
    string? MentorName,
    bool MentorDeferred,
    int Capacity,
    int? SessionsPreviewCount,
    string? PendingMentorText = null,
    DateOnly? ProgramStart = null,
    DateOnly? ProgramEnd = null,
    IReadOnlyList<ClassAssistantSessionPreviewDto>? SessionsPreview = null);

/// <summary>One planned session in the review card. The list is capped, so it can be shorter than SessionsPreviewCount.</summary>
public sealed record ClassAssistantSessionPreviewDto(DateOnly Date, TimeOnly Start, TimeOnly End);

/// <summary>The program being assembled, as the draft card shows it.</summary>
public sealed record ProgramDraftDto(string? Name, DateOnly? StartDate, DateOnly? EndDate, string? Description, string? HopeSchoolLink);

/// <summary>The course being assembled, as the draft card shows it.</summary>
public sealed record CourseDraftDto(long? ProgramId, string? ProgramName, string? Name, CourseLevel? Level, string? Goal, string? Description);

/// <summary>One sentence about a draft problem, written in the language of the request. Blocking ones stop Confirm.</summary>
public sealed record ClassAssistantNoticeDto(string Text, bool Blocking, string? Code = null);

/// <summary>What the UI needs to draw the draft card and the buttons under one assistant message.</summary>
public sealed record ClassAssistantPayloadDto(
    ClassAssistantDraftDto Draft,
    IReadOnlyList<DraftField> Missing,
    IReadOnlyList<DraftIssue> Issues,
    IReadOnlyList<DraftChoice> Choices,
    bool AskMentor,
    bool CanConfirm,
    IReadOnlyList<ClassAssistantNoticeDto>? Notices = null,
    // Absent in payloads stored before targets existed: they read as class payloads.
    DraftTarget Target = DraftTarget.Class,
    ProgramDraftDto? Program = null,
    CourseDraftDto? Course = null,
    DraftTarget? Awaiting = null,
    bool IsBundle = false,
    bool CreatingProgram = false,
    bool CreatingCourse = false);

public sealed record AssistantReply(string Text, ClassAssistantPayloadDto Payload);

/// <summary>Payload of the system message written when a class is created from the draft.</summary>
public sealed record ClassCreatedPayloadDto(
    long? ClassId,
    string ClassName,
    int SessionsCount,
    bool MentorDeferred,
    long? CreatedProgramId = null,
    string? CreatedProgramName = null,
    long? CreatedCourseId = null,
    string? CreatedCourseName = null);

/// <summary>Payload of the system message written when a program or a course is created: what it is, and the yes/no buttons.</summary>
public sealed record CreatedItemPayloadDto(DraftTarget Kind, long? Id, string Name, IReadOnlyList<DraftChoice> Choices);

public sealed record ClassAssistantMessageDto(
    long Id,
    AssistantMessageRole Role,
    AssistantMessageKind Kind,
    string Content,
    ClassAssistantPayloadDto? Payload,
    ClassCreatedPayloadDto? ClassCreated,
    short? Feedback,
    DateTimeOffset CreatedAt,
    // The UI needs it to retry a failed message even after the page was reloaded.
    Guid? ClientMessageId,
    CreatedItemPayloadDto? CreatedItem = null);

/// <summary>
/// A direct change to the draft (the edit buttons and the choice buttons). A null field means "unchanged".
/// Never calls the model. <paramref name="ApplySlot"/> is "HH:mm-HH:mm" from a time-slot button.
/// </summary>
public sealed record ClassAssistantDraftEdit(
    long? CourseId,
    string? Name,
    DateOnly? StartDate,
    DateOnly? EndDate,
    IReadOnlyList<ClassAssistantSlotDto>? Slots,
    long? MentorId,
    bool? MentorDeferred,
    int? Capacity,
    bool ReaskCourse = false,
    bool ReaskMentor = false,
    string? ApplySlot = null,
    long? ProgramId = null,
    string? ProgramName = null,
    DateOnly? ProgramStartDate = null,
    DateOnly? ProgramEndDate = null,
    string? NewCourseName = null,
    CourseLevel? CourseLevel = null,
    string? CreateProgram = null,
    string? CreateCourse = null,
    string? UseExisting = null,
    bool ReaskProgram = false,
    bool ContinueNext = false,
    bool Finish = false,
    bool BrowsePrograms = false,
    string? BackToStep = null);

/// <summary>AssistantMessage is the template reply that follows a move to another step; null for every other edit.</summary>
public sealed record ClassAssistantDraftUpdatedDto(long ConversationId, DateTimeOffset Version, ClassAssistantMessageDto? EditMessage,
    ClassAssistantMessageDto? AssistantMessage = null);

/// <summary>Result of creating a program or a course from the draft: the new id and name, and the "create the next one?" message.</summary>
public sealed record ClassAssistantCreatedResultDto(
    long ConversationId,
    DateTimeOffset Version,
    long CreatedId,
    string Name,
    ClassAssistantMessageDto SystemMessage);

public sealed record ClassAssistantConfirmResultDto(
    long ConversationId,
    DateTimeOffset Version,
    long ClassId,
    string ClassName,
    int SessionsCount,
    bool MentorDeferred,
    ClassAssistantMessageDto SystemMessage,
    long? CreatedProgramId = null,
    string? CreatedProgramName = null,
    long? CreatedCourseId = null,
    string? CreatedCourseName = null);

/// <summary>
/// A vote moves the counters on the conversation, which moves its version: the UI must take the new one or its next
/// edit or confirm is a conflict.
/// </summary>
public sealed record ClassAssistantFeedbackResultDto(ClassAssistantMessageDto Message, DateTimeOffset Version);

public sealed record ClassAssistantConversationSummaryDto(
    long Id,
    string? Title,
    AssistantConversationStatus Status,
    long? CreatedClassId,
    // The class was created and has since been deleted: the history shows "class removed" instead of a dead link.
    bool CreatedClassRemoved,
    DateTimeOffset LastMessageAt);

public sealed record ClassAssistantConversationDto(
    long Id,
    string? Title,
    AssistantConversationStatus Status,
    DateTimeOffset Version,
    long? CreatedClassId,
    bool CreatedClassRemoved,
    IReadOnlyList<ClassAssistantMessageDto> Messages,
    long? CreatedProgramId = null,
    long? CreatedCourseId = null,
    // Created, and the record has since been deleted: the same "removed" flag as the class has.
    bool CreatedProgramRemoved = false,
    bool CreatedCourseRemoved = false,
    ClassAssistantPayloadDto? CurrentPayload = null);

public sealed record ClassAssistantTurnDto(
    long ConversationId,
    DateTimeOffset Version,
    ClassAssistantMessageDto UserMessage,
    ClassAssistantMessageDto AssistantMessage,
    AssistantConversationStatus Status);
