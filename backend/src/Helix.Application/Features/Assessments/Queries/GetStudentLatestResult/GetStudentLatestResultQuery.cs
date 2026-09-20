using Helix.Application.Features.Assessments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetStudentLatestResult;

public record GetStudentLatestResultQuery(long StudentId, long? AttemptId = null) : IRequest<AttemptResultDto?>;
