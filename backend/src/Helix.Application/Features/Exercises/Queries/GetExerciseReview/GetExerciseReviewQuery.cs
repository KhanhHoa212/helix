using FluentValidation;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;
using MediatR;

namespace Helix.Application.Features.Exercises.Queries.GetExerciseReview;

public record ExerciseReviewPageDto(int Number, string Text, string Method, IReadOnlyList<string> Warnings, string ImageUrl);
public record ExerciseReviewDto(long AssignmentId, string Title, decimal MaxScore, string AssignmentStatus, bool Configured,
    string Status, string? Failure, string? SourceName, string? SourceSha256, DateTimeOffset? UpdatedAt,
    IReadOnlyList<ExerciseReviewPageDto> Pages, ExerciseDraftDto Draft, string? SourceUrl = null);
public record GetExerciseReviewQuery(long AssignmentId) : IRequest<ExerciseReviewDto>;
public class GetExerciseReviewQueryValidator : AbstractValidator<GetExerciseReviewQuery>
{
    public GetExerciseReviewQueryValidator() => RuleFor(x => x.AssignmentId).GreaterThan(0);
}
public class GetExerciseReviewQueryHandler(IApplicationDbContext context, ICurrentUserService user,
    IFileStorageService storage, IExercisePdfService pdf) : IRequestHandler<GetExerciseReviewQuery, ExerciseReviewDto>
{
    public async Task<ExerciseReviewDto> Handle(GetExerciseReviewQuery request, CancellationToken cancellationToken)
    {
        var assignment = await ExerciseAccess.MentorAsync(context, user, request.AssignmentId, true, cancellationToken);
        var exercise = assignment.Exercise;
        var pages = new List<ExerciseReviewPageDto>();
        foreach (var page in ExerciseJson.Pages(exercise?.PagesJson))
        {
            var url = string.IsNullOrEmpty(page.ImageKey) ? "" : await storage.GetPresignedUrlAsync(page.ImageKey, TimeSpan.FromMinutes(15), cancellationToken);
            pages.Add(new(page.Number, page.Text, page.Method, page.Warnings, url));
        }
        return new(assignment.Id, assignment.Title, assignment.MaxScore, assignment.Status.ToString(), pdf.IsConfigured,
            exercise?.Status ?? "none", exercise?.Failure, exercise?.SourceName, exercise?.SourceSha256,
            exercise?.UpdatedAt, pages, ExerciseJson.Draft(exercise?.DraftJson),
            exercise is null ? null : await storage.GetPresignedUrlAsync(exercise.SourceKey, TimeSpan.FromMinutes(15), cancellationToken));
    }
}
