using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Assessments.Commands.GeneratePractice;

public record GeneratePracticeCommand(
    IReadOnlyList<int> SkillAreaIds,
    CourseLevel Level,
    int QuestionCount,
    int TimeLimitMinutes) : IRequest<AssessmentDto>;
