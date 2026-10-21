using Helix.Application.Features.Submissions.DTOs;
using MediatR;

namespace Helix.Application.Features.Submissions.Commands.CreateSubmission;

public sealed record SubmissionUpload(Stream Stream, string FileName, string ContentType, long FileSize);

public record CreateSubmissionCommand(
    long AssignmentId,
    string? TextResponse,
    IReadOnlyList<SubmissionUpload> Files,
    Guid IdempotencyKey,
    IReadOnlyList<Helix.Application.Features.Exercises.DTOs.ExerciseAnswerDto>? ExerciseAnswers = null) : IRequest<SubmissionDto>;
