using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Assessments.Commands.CreateAssessment;

public record CreateAssessmentCommand(
    string Title,
    string? Description,
    AssessmentPurpose Purpose,
    long BankId,
    long? ClassId,
    long? ProgramId,
    int TimeLimitMinutes,
    int MaxAttempts,
    decimal ElementaryThreshold,
    decimal IntermediateThreshold,
    bool IsStaged,
    decimal BranchThreshold,
    DateTimeOffset? Deadline,
    int? QuestionCount = null) : IRequest<AssessmentDto>;
