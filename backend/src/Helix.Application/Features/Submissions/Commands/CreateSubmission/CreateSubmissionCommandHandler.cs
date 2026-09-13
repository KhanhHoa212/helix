using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Submissions.DTOs;
using Helix.Application.Features.Files;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text;

namespace Helix.Application.Features.Submissions.Commands.CreateSubmission;

public class CreateSubmissionCommandHandler : IRequestHandler<CreateSubmissionCommand, SubmissionDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IFileStorageService _storage;

    public CreateSubmissionCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _storage = storage;
    }

    public async Task<SubmissionDto> Handle(CreateSubmissionCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Student)
        {
            throw new ForbiddenAccessException("Only a student may submit work.");
        }

        var assignment = await _context.Assignments
            .AsNoTracking()
            .Where(item => item.Id == request.AssignmentId)
            .Select(item => new
            {
                item.Id,
                item.Title,
                item.ClassId,
                item.Status,
                item.Deadline,
                item.AllowLateSubmission,
                item.AllowResubmission,
                item.MaxResubmissionCount,
                item.MaxSubmissionFiles
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (assignment is null)
        {
            throw new NotFoundException(nameof(Assignment), request.AssignmentId);
        }

        var enrolled = await _context.Enrollments.AsNoTracking().AnyAsync(
            enrollment => enrollment.ClassId == assignment.ClassId
                && enrollment.StudentId == actor.Id
                && enrollment.Status == EnrollmentStatus.Active,
            cancellationToken);

        if (!enrolled)
        {
            throw new ForbiddenAccessException("The student is not actively enrolled in the assignment's class.");
        }

        var fingerprintParts = new List<string> { request.TextResponse?.Trim() ?? string.Empty };
        foreach (var file in request.Files)
        {
            if (!file.Stream.CanSeek)
            {
                throw new ValidationException("Files", "Uploaded file streams must support seeking.");
            }

            var originalPosition = file.Stream.Position;
            var contentHash = Convert.ToHexString(
                await SHA256.HashDataAsync(file.Stream, cancellationToken));
            file.Stream.Position = originalPosition;
            fingerprintParts.Add($"{file.FileName}|{file.ContentType}|{file.FileSize}|{contentHash}");
        }

        var fingerprintSource = string.Join('\n', fingerprintParts);
        var fingerprint = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(fingerprintSource)));
        var replay = await _context.Submissions.AsNoTracking()
            .Where(item => item.AssignmentId == assignment.Id
                && item.StudentId == actor.Id
                && item.IdempotencyKey == request.IdempotencyKey)
            .Select(item => new
            {
                Submission = item,
                Files = item.Files.Select(file => new SubmissionFileDto(file.Id, file.FileName, file.FileSize)).ToList(),
                CurrentGrade = item.Grades.Where(grade => grade.IsCurrent)
                    .Select(grade => new SubmissionGradeDto(
                        grade.Id, grade.Score, grade.Feedback, grade.ChangeReason, grade.GradedAt))
                    .SingleOrDefault()
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (replay is not null)
        {
            if (replay.Submission.RequestFingerprint != fingerprint)
            {
                throw new ConflictException("The idempotency key was already used with different submission content.");
            }

            return new SubmissionDto(
                replay.Submission.Id, assignment.Id, assignment.Title, actor.Id, string.Empty,
                replay.Submission.AttemptNumber, replay.Submission.TextResponse, replay.Submission.SubmittedAt,
                replay.Submission.Status, replay.Files,
                replay.Submission.Status == SubmissionStatus.Returned ? replay.CurrentGrade : null,
                replay.Submission.CreatedAt, replay.Submission.UpdatedAt);
        }

        if (assignment.Status is AssignmentStatus.Draft or AssignmentStatus.Closed)
        {
            throw new ConflictException("The assignment is not accepting submissions.");
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        if (now >= assignment.Deadline)
        {
            throw new ConflictException("The assignment deadline has passed. Submissions are closed.");
        }

        if (request.Files.Count > assignment.MaxSubmissionFiles)
        {
            throw new ConflictException($"The assignment accepts at most {assignment.MaxSubmissionFiles} file(s).");
        }

        var previousAttempts = await _context.Submissions.AsNoTracking()
            .Where(item => item.AssignmentId == assignment.Id && item.StudentId == actor.Id)
            .OrderBy(item => item.AttemptNumber)
            .Select(item => new { item.AttemptNumber, item.Status })
            .ToListAsync(cancellationToken);
        var latestAttempt = previousAttempts.LastOrDefault();
        if (latestAttempt is not null && latestAttempt.Status != SubmissionStatus.NotSubmitted)
        {
            throw new ConflictException("Remove the current submission before uploading a replacement.");
        }

        var nextAttempt = latestAttempt is null ? (short)1 : (short)(latestAttempt.AttemptNumber + 1);
        var maxAttempts = assignment.AllowResubmission ? 1 + assignment.MaxResubmissionCount : 1;

        if (nextAttempt > maxAttempts)
        {
            throw new ConflictException("No submission attempts remain for this assignment.");
        }

        var uploaded = new List<(SubmissionUpload File, string Key)>();
        try
        {
            foreach (var file in request.Files)
            {
                var key = await _storage.UploadFileAsync(
                    file.Stream, file.FileName, file.ContentType, cancellationToken);
                uploaded.Add((file, key));
            }
        }
        catch
        {
            await FileStorageCleanup.DeleteBestEffortAsync(_storage, uploaded.Select(item => item.Key));
            throw;
        }

        var submission = new Submission
        {
            AssignmentId = assignment.Id,
            StudentId = actor.Id,
            AttemptNumber = nextAttempt,
            IdempotencyKey = request.IdempotencyKey,
            RequestFingerprint = fingerprint,
            TextResponse = string.IsNullOrWhiteSpace(request.TextResponse) ? null : request.TextResponse.Trim(),
            SubmittedAt = now,
            Status = SubmissionStatus.Submitted,
            Files = uploaded.Select(item => new SubmissionFile
            {
                FileName = item.File.FileName,
                FileUrl = item.Key,
                FileSize = item.File.FileSize
            }).ToList()
        };

        _context.Submissions.Add(submission);
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
        {
            await FileStorageCleanup.DeleteBestEffortAsync(_storage, uploaded.Select(item => item.Key));
            throw new ConflictException("A competing submission used the same attempt. Refresh and try again.", exception);
        }

        return new SubmissionDto(
            submission.Id, assignment.Id, assignment.Title, actor.Id, string.Empty,
            submission.AttemptNumber, submission.TextResponse, submission.SubmittedAt, submission.Status,
            submission.Files.Select(file => new SubmissionFileDto(file.Id, file.FileName, file.FileSize)).ToList(),
            null, submission.CreatedAt, submission.UpdatedAt);
    }
}
