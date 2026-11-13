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
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Features.Submissions.Commands.CreateSubmission;

public class CreateSubmissionCommandHandler : IRequestHandler<CreateSubmissionCommand, SubmissionDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IFileStorageService _storage;
    private readonly IAppNotificationPublisher _publisher;
    private readonly ISubmissionAiFeedbackNotifier _aiNotifier;

    public CreateSubmissionCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IFileStorageService storage,
        IAppNotificationPublisher publisher,
        ISubmissionAiFeedbackNotifier? aiNotifier = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _storage = storage;
        _publisher = publisher;
        _aiNotifier = aiNotifier ?? new NoOpSubmissionAiFeedbackNotifier();
    }

    public async Task<SubmissionDto> Handle(CreateSubmissionCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Student)
        {
            throw new ForbiddenAccessException("Only a student may submit work.");
        }

        var studentName = await _context.Users.AsNoTracking()
            .Where(u => u.Id == actor.Id)
            .Select(u => u.FullName)
            .SingleOrDefaultAsync(cancellationToken) ?? "Học viên";

        var assignment = await _context.Assignments
            .AsNoTracking()
            .Where(item => item.Id == request.AssignmentId)
            .Select(item => new
            {
                item.Id,
                item.Title,
                item.ClassId,
                MentorId = (long?)item.Class.MentorId,
                item.Status,
                item.Deadline,
                item.AllowLateSubmission,
                item.AllowResubmission,
                item.MaxResubmissionCount,
                item.MaxSubmissionFiles,
                item.Exercise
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

        var text = request.TextResponse?.Trim() ?? string.Empty;
        var answersForFingerprint = request.ExerciseAnswers?.OrderBy(a => a.QuestionId, StringComparer.Ordinal).ToList();
        var filesForFingerprint = new List<FileFingerprint>();
        IReadOnlyList<ExerciseQuestionDto>? exerciseQuestions = null;
        ExerciseEvaluationDto? evaluation = null;
        if (assignment.Exercise is { } exercise)
        {
            if (exercise.Status != "approved" || request.ExerciseAnswers is null || request.Files.Count > 0 || !string.IsNullOrWhiteSpace(request.TextResponse))
                throw new ConflictException("Use the approved interactive exercise form to submit this assignment.");
            exerciseQuestions = ExerciseJson.Draft(exercise.DraftJson).Questions;
            evaluation = ExerciseRules.Evaluate(exerciseQuestions, request.ExerciseAnswers);
        }
        else if (request.ExerciseAnswers is not null)
            throw new ConflictException("This assignment has no interactive exercise.");
        foreach (var file in request.Files)
        {
            if (!file.Stream.CanSeek)
            {
                throw new ValidationException("Files", "Uploaded file streams must support seeking.");
            }

            var originalPosition = file.Stream.Position;
            try
            {
                var contentHash = Convert.ToHexString(await SHA256.HashDataAsync(file.Stream, cancellationToken));
                filesForFingerprint.Add(new(file.FileName, file.ContentType, file.FileSize, contentHash));
            }
            finally
            {
                file.Stream.Position = originalPosition;
            }
        }

        // Structured fields cannot absorb text/file separators. A version tag plus a full
        // base64 SHA-256 digest fits the existing 64-character column without a migration.
        var fingerprintSource = ExerciseJson.Write(new { Text = text, Answers = answersForFingerprint, Files = filesForFingerprint });
        var fingerprint = "v2:" + Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(fingerprintSource)));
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
            if (replay.Submission.RequestFingerprint != fingerprint &&
                !MatchesLegacyFingerprint(replay.Submission, replay.Files, text, answersForFingerprint, filesForFingerprint))
            {
                throw new ConflictException("The idempotency key was already used with different submission content.");
            }

            return new SubmissionDto(
                replay.Submission.Id, assignment.Id, assignment.Title, actor.Id, string.Empty,
                replay.Submission.AttemptNumber,
                SubmissionAnswerText.ForRead(replay.Submission.TextResponse, replay.Submission.ExerciseAnswersJson, assignment.Exercise?.DraftJson),
                replay.Submission.SubmittedAt,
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
            ExerciseAnswersJson = request.ExerciseAnswers is null ? null : ExerciseJson.Write(request.ExerciseAnswers),
            ExerciseSuggestedScore = evaluation?.RequiresManualGrading == true ? null : evaluation?.EarnedPoints,
            SubmittedAt = now,
            Status = SubmissionStatus.Submitted,
            Files = uploaded.Select(item => new SubmissionFile
            {
                FileName = item.File.FileName,
                FileUrl = item.Key,
                FileSize = item.File.FileSize
            }).ToList()
        };

        var hasEssay = exerciseQuestions?.Any(q => q.Kind is "Essay") == true;
        if (exerciseQuestions is not null)
        {
            submission.AiFeedback = hasEssay
                ? new SubmissionAiFeedback { GenerationStatus = AiFeedbackGenerationStatus.Pending }
                : new SubmissionAiFeedback
                {
                    GenerationStatus = AiFeedbackGenerationStatus.Generated,
                    SuggestedScore = evaluation?.EarnedPoints,
                    GeneratedAt = now
                };
        }

        try
        {
            await _context.ExecuteSubmissionAsync(assignment.Id, actor.Id, async token =>
            {
                var current = await _context.Assignments.AsNoTracking()
                    .Where(item => item.Id == assignment.Id)
                    .Select(item => new
                    {
                        item.Status,
                        item.Deadline,
                        item.ClassId,
                        item.AllowResubmission,
                        item.MaxResubmissionCount,
                        item.MaxSubmissionFiles,
                        ExerciseId = item.Exercise == null ? (long?)null : item.Exercise.Id
                    })
                    .SingleOrDefaultAsync(token);
                now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
                if (current is null || current.Status is AssignmentStatus.Draft or AssignmentStatus.Closed ||
                    now >= current.Deadline || request.Files.Count > current.MaxSubmissionFiles ||
                    nextAttempt > (current.AllowResubmission ? 1 + current.MaxResubmissionCount : 1) ||
                    current.ExerciseId != assignment.Exercise?.Id)
                    throw new ConflictException("The assignment changed or is no longer accepting this submission. Refresh and try again.");
                if (!await _context.Enrollments.AsNoTracking().AnyAsync(enrollment =>
                    enrollment.ClassId == current.ClassId && enrollment.StudentId == actor.Id &&
                    enrollment.Status == EnrollmentStatus.Active, token))
                    throw new ForbiddenAccessException("The student is not actively enrolled in the assignment's class.");
                submission.SubmittedAt = now;
                if (exerciseQuestions is not null)
                {
                    await ExerciseResponseState.StageAsync(_context, assignment.Id, actor.Id,
                        submission.ExerciseAnswersJson!, token);
                    // Human-readable submission for the existing Mentor grading screen, without keys or suggested score.
                    submission.TextResponse = SubmissionAnswerText.Format(exerciseQuestions, request.ExerciseAnswers!);
                }

                _context.Submissions.Add(submission);
                if (assignment.MentorId.HasValue && assignment.MentorId.Value != actor.Id)
                {
                    var title = "Bài nộp mới";
                    var content = $"{studentName} đã nộp bài tập \"{assignment.Title}\" (lần {submission.AttemptNumber}).";
                    var linkUrl = $"/mentor/grading?assignmentId={assignment.Id}";
                    _publisher.Enqueue(assignment.MentorId.Value, NotificationType.SubmissionReceived, title, content, linkUrl);
                }
                await _context.SaveChangesAsync(token);
            }, cancellationToken);
            await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);
            if (hasEssay)
            {
                _aiNotifier.Notify();
            }
        }
        catch (DbUpdateConcurrencyException exception)
        {
            await FileStorageCleanup.DeleteBestEffortAsync(_storage, uploaded.Select(item => item.Key));
            throw new ConflictException("A competing submission used the same attempt. Refresh and try again.", exception);
        }
        catch
        {
            await FileStorageCleanup.DeleteBestEffortAsync(_storage, uploaded.Select(item => item.Key));
            throw;
        }

        return new SubmissionDto(
            submission.Id, assignment.Id, assignment.Title, actor.Id, studentName,
            submission.AttemptNumber, submission.TextResponse, submission.SubmittedAt, submission.Status,
            submission.Files.Select(file => new SubmissionFileDto(file.Id, file.FileName, file.FileSize)).ToList(),
            null, submission.CreatedAt, submission.UpdatedAt);
    }

    private sealed record FileFingerprint(string FileName, string ContentType, long FileSize, string ContentHash);

    private static bool MatchesLegacyFingerprint(
        Submission submission, IReadOnlyList<SubmissionFileDto> savedFiles, string text,
        IReadOnlyList<ExerciseAnswerDto>? answers, IReadOnlyList<FileFingerprint> files)
    {
        // Never fall back on a v2 mismatch. The old delimiter hash alone is NOT proof
        // of equality: also verify the persisted payload shape and reject ambiguous metadata.
        if (submission.RequestFingerprint is not { Length: 64 } legacy ||
            !legacy.All(Uri.IsHexDigit) || savedFiles.Count != files.Count ||
            files.Any(file => file.FileName.IndexOfAny(['|', '\r', '\n']) >= 0 ||
                file.ContentType.IndexOfAny(['|', '\r', '\n']) >= 0))
            return false;

        if (answers is null)
        {
            if (submission.ExerciseAnswersJson is not null || (submission.TextResponse?.Trim() ?? "") != text)
                return false;
        }
        else if (submission.ExerciseAnswersJson is null ||
            ExerciseJson.Write(ExerciseJson.Read<List<ExerciseAnswerDto>>(submission.ExerciseAnswersJson)
                .OrderBy(a => a.QuestionId, StringComparer.Ordinal)) != ExerciseJson.Write(answers))
            return false;

        var parts = new List<string> { text };
        if (answers is not null) parts.Add(ExerciseJson.Write(answers));
        parts.AddRange(files.Select(file => $"{file.FileName}|{file.ContentType}|{file.FileSize}|{file.ContentHash}"));
        return legacy == Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\n', parts))));
    }

    private sealed class NoOpSubmissionAiFeedbackNotifier : ISubmissionAiFeedbackNotifier
    {
        public void Notify() { }
        public Task WaitForNotificationAsync(TimeSpan timeout, CancellationToken cancellationToken) => Task.CompletedTask;
    }
}
