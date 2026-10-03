using Helix.Application.Features.Assessments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetAttemptQuestions;

public record GetAttemptQuestionsQuery(long AttemptId) : IRequest<IReadOnlyList<AttemptQuestionDto>>;
