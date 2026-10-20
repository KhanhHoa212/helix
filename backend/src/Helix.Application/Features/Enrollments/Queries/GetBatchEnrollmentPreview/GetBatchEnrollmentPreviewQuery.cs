using FluentValidation;
using MediatR;

namespace Helix.Application.Features.Enrollments.Queries.GetBatchEnrollmentPreview;

public record BatchEnrollmentPreviewDto(int CandidateCount, int AlreadyEnrolledCount, int ToEnrollCount,
    int ActiveCount, int Capacity, bool CanEnroll, string? BlockedReason, string Version, string ClassName);
public record GetBatchEnrollmentPreviewQuery(long BatchId, long ClassId) : IRequest<BatchEnrollmentPreviewDto>;

public class GetBatchEnrollmentPreviewQueryValidator : AbstractValidator<GetBatchEnrollmentPreviewQuery>
{
    public GetBatchEnrollmentPreviewQueryValidator()
    {
        RuleFor(x => x.BatchId).GreaterThan(0);
        RuleFor(x => x.ClassId).GreaterThan(0);
    }
}
