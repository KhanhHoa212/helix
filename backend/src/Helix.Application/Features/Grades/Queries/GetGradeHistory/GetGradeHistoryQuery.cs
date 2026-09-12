using Helix.Application.Features.Grades.DTOs;
using MediatR;

namespace Helix.Application.Features.Grades.Queries.GetGradeHistory;

public record GetGradeHistoryQuery(long SubmissionId) : IRequest<IReadOnlyCollection<GradeDto>>;
