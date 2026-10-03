using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetQuestionAudioUrl;

public record GetQuestionAudioUrlQuery(long QuestionId, long? AttemptId = null) : IRequest<QuestionAudioUrlResult>;

public record QuestionAudioUrlResult(string Url, int AllowedPlays, int ExpiresInMinutes);
