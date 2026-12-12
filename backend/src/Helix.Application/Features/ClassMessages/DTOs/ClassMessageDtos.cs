using Helix.Domain.Enums;

namespace Helix.Application.Features.ClassMessages.DTOs;

public sealed record ClassMessageUpload(
    Stream Stream,
    string FileName,
    string ContentType,
    long FileSize);

public sealed record ClassMessageAttachmentDto(
    long Id,
    string FileName,
    string ContentType,
    long FileSize,
    string? PreviewUrl = null);

public sealed record ClassMessageDto(
    long Id,
    long ClassId,
    long StudentId,
    long SenderId,
    string SenderName,
    UserRole SenderRole,
    bool IsMine,
    long? SessionId,
    string? SessionTitle,
    string Content,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ReadAt,
    IReadOnlyList<ClassMessageAttachmentDto> Attachments);

public sealed record ClassMessagesPageDto(
    IReadOnlyList<ClassMessageDto> Items,
    bool HasMore,
    long? NextBeforeId,
    int TotalCount);

public sealed record ClassMessageUnreadCountDto(int UnreadCount);

public sealed record ClassMessageInboxClassDto(
    long ClassId,
    string ClassName,
    string CourseName,
    string? MentorName,
    int UnreadCount,
    int MessageCount,
    string? LastMessagePreview,
    bool LastHasAttachments,
    DateTimeOffset? LastMessageAt,
    long? LastStudentId,
    string? LastStudentName);

public sealed record ClassMessageInboxSummaryDto(
    int TotalUnreadCount,
    IReadOnlyList<ClassMessageInboxClassDto> Classes);

public sealed record ClassMessageThreadDto(
    long StudentId,
    string StudentName,
    string StudentEmail,
    int MessageCount,
    int UnreadCount,
    string? LastMessagePreview,
    bool LastHasAttachments,
    DateTimeOffset? LastMessageAt);

/// <summary>
/// Realtime push for a new Q&amp;A message, shaped for one receiver: <see cref="ClassMessageDto.IsMine"/>
/// is true only on the sender's own other devices. <paramref name="LinkUrl"/> opens the thread.
/// </summary>
public sealed record ClassMessageRealtimeDto(
    ClassMessageDto Message,
    string ClassName,
    string LinkUrl);
