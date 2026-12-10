using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassMessages.Common;
using Helix.Application.Features.ClassMessages.DTOs;
using Helix.Application.Features.Files;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.ClassMessages.Commands.SendClassMessage;

public sealed record SendClassMessageCommand(
    long ClassId,
    long? StudentId,
    long? SessionId,
    string? Content,
    IReadOnlyList<ClassMessageUpload> Files) : IRequest<ClassMessageDto>;

public sealed class SendClassMessageCommandValidator : AbstractValidator<SendClassMessageCommand>
{
    public SendClassMessageCommandValidator()
    {
        RuleFor(c => c.ClassId).GreaterThan(0);

        RuleFor(c => c)
            .Must(c => !string.IsNullOrWhiteSpace(c.Content) || c.Files.Count > 0)
            .WithMessage("A message or at least one file attachment is required.");

        RuleFor(c => c.Content)
            .MaximumLength(ClassMessagePolicy.MaxContentLength)
            .When(c => c.Content is not null);

        RuleFor(c => c.Files)
            .Must(files => files.Count <= ClassMessagePolicy.MaxFilesPerMessage)
            .WithMessage($"You can attach up to {ClassMessagePolicy.MaxFilesPerMessage} files per message.");

        RuleForEach(c => c.Files).ChildRules(file =>
        {
            file.RuleFor(f => f.FileName).NotEmpty().MaximumLength(255);
            file.RuleFor(f => f.FileSize)
                .GreaterThan(0)
                .LessThanOrEqualTo(FileUploadPolicy.MaxFileSizeBytes)
                .WithMessage($"Each file must be 10 MB or smaller.");
            file.RuleFor(f => f.FileName)
                .Must(name => FileUploadPolicy.AllowedExtensions.Contains(Path.GetExtension(name)))
                .WithMessage("File type is not allowed.");
        });
    }
}

public sealed class SendClassMessageCommandHandler
    : IRequestHandler<SendClassMessageCommand, ClassMessageDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;
    private readonly IAppNotificationPublisher _notifications;
    private readonly ILogger<SendClassMessageCommandHandler> _logger;

    public SendClassMessageCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage,
        IAppNotificationPublisher notifications,
        ILogger<SendClassMessageCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
        _notifications = notifications;
        _logger = logger;
    }

    public async Task<ClassMessageDto> Handle(
        SendClassMessageCommand request,
        CancellationToken cancellationToken)
    {
        var access = await ClassMessagePolicy.EnsureThreadAccessAsync(
            _context, _currentUser, request.ClassId, request.StudentId, cancellationToken);

        string? sessionTitle = null;
        long? validSessionId = null;
        if (request.SessionId.HasValue && request.SessionId.Value > 0)
        {
            var session = await _context.Sessions.AsNoTracking()
                .Where(s => s.Id == request.SessionId.Value && s.ClassId == access.ClassId)
                .Select(s => new { s.Id, s.Title })
                .SingleOrDefaultAsync(cancellationToken)
                ?? throw new Helix.Application.Common.Exceptions.ValidationException(
                    "sessionId",
                    "The selected session does not belong to this class.");

            validSessionId = session.Id;
            sessionTitle = session.Title;
        }

        var uploadedKeys = new List<string>();
        var attachments = new List<ClassMessageAttachment>();

        try
        {
            foreach (var file in request.Files)
            {
                var safeName = Path.GetFileName(file.FileName.Trim());
                var contentType = string.IsNullOrWhiteSpace(file.ContentType)
                    ? "application/octet-stream"
                    : file.ContentType.Trim();

                var key = await _storage.UploadFileAsync(file.Stream, safeName, contentType, cancellationToken);
                uploadedKeys.Add(key);
                attachments.Add(new ClassMessageAttachment
                {
                    FileName = safeName,
                    FileUrl = key,
                    ContentType = contentType.Length > 150 ? contentType[..150] : contentType,
                    FileSize = file.FileSize
                });
            }

            var message = new ClassMessage
            {
                ClassId = access.ClassId,
                StudentId = access.TargetStudentId,
                SenderId = access.Actor.Id,
                SessionId = validSessionId,
                Content = (request.Content ?? string.Empty).Trim(),
                CreatedAt = DateTimeOffset.UtcNow,
                Attachments = attachments
            };

            _context.ClassMessages.Add(message);
            // Enqueue recipient notification BEFORE SaveChanges so both message and notification persist in 1 DB roundtrip.
            EnqueueRecipientNotification(access, message);
            await _context.SaveChangesAsync(cancellationToken);

            // Push realtime SignalR notification after persistence without failing message delivery.
            try
            {
                await _notifications.DispatchQueuedRealtimeAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to push realtime notification for class message {MessageId}", message.Id);
            }

            var attachmentDtos = new List<ClassMessageAttachmentDto>(message.Attachments.Count);
            foreach (var attachment in message.Attachments)
            {
                string? previewUrl = null;
                if (Helix.Application.Features.ClassMessages.Queries.GetClassMessages.GetClassMessagesQueryHandler
                    .IsImageAttachment(attachment.FileName, attachment.ContentType))
                {
                    try
                    {
                        var signed = await _storage.GetPresignedUrlAsync(
                            attachment.FileUrl, TimeSpan.FromMinutes(15), cancellationToken);
                        if (!string.IsNullOrWhiteSpace(signed))
                        {
                            previewUrl = signed;
                        }
                    }
                    catch
                    {
                        // Ignore preview signing failures so sending still succeeds.
                    }
                }

                attachmentDtos.Add(new ClassMessageAttachmentDto(
                    attachment.Id,
                    attachment.FileName,
                    attachment.ContentType,
                    attachment.FileSize,
                    previewUrl));
            }

            return new ClassMessageDto(
                message.Id,
                message.ClassId,
                message.StudentId,
                message.SenderId,
                access.Actor.FullName,
                access.Actor.Role,
                true,
                message.SessionId,
                sessionTitle,
                message.Content,
                message.CreatedAt,
                message.ReadAt,
                attachmentDtos);
        }
        catch
        {
            // Clean up any already-uploaded objects if persistence fails.
            foreach (var key in uploadedKeys)
            {
                try
                {
                    await _storage.DeleteFileAsync(key, CancellationToken.None);
                }
                catch (Exception cleanupEx)
                {
                    _logger.LogWarning(cleanupEx, "Failed to roll back uploaded class message file {Key}", key);
                }
            }
            throw;
        }
    }

    private void EnqueueRecipientNotification(
        ClassMessagePolicy.ResolvedClassAccess access,
        ClassMessage message)
    {
        try
        {
            var preview = string.IsNullOrWhiteSpace(message.Content)
                ? $"Sent {message.Attachments.Count} attachment(s)."
                : message.Content.Length > 120
                    ? message.Content[..120] + "…"
                    : message.Content;

            if (access.Actor.Role == UserRole.Student && access.ClassMentorId.HasValue)
            {
                _notifications.Enqueue(
                    access.ClassMentorId.Value,
                    NotificationType.System,
                    $"Question from {access.Actor.FullName} ({access.ClassName})",
                    preview,
                    $"/mentor/classes/{access.ClassId}?view=messages&studentId={access.TargetStudentId}");
            }
            else if (access.Actor.Role == UserRole.Mentor)
            {
                var studentLink = message.SessionId.HasValue
                    ? $"/student/classes/{access.ClassId}/sessions/{message.SessionId.Value}?view=messages"
                    : $"/student/classes/{access.ClassId}?view=messages";

                _notifications.Enqueue(
                    access.TargetStudentId,
                    NotificationType.System,
                    $"Reply from {access.Actor.FullName} ({access.ClassName})",
                    preview,
                    studentLink);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to enqueue notification for class message");
        }
    }
}
